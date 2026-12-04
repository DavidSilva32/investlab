// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StatementImportMonthSummary } from "@/app/(private)/financas/_components/statement-import-month-summary";

const api = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ apiRequest: api.request }));

const bill = {
  id: "1",
  source: "entry",
  description: "Teste",
  dueDate: "2026-11-10",
  amount: "20",
};
const windowOfBills = {
  overdueSince: "2026-11-01",
  through: "2026-12-08",
  overdue: [bill],
  upcoming: [bill, { ...bill, id: "2", dueDate: "2026-12-01" }],
};

function show(month = "2026-11") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <StatementImportMonthSummary month={month} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  api.request.mockReset();
});

describe("summary of an imported month", () => {
  it("shows the posted balance and counts only unique pending bills in that month", async () => {
    api.request.mockImplementation((url: string) =>
      Promise.resolve(
        url === "/api/finance-overview?month=2026-11"
          ? {
              summary: {
                realizedIncome: "200",
                realizedExpenses: "50",
                recordedBalance: "150",
                expectedBalance: "900",
              },
            }
          : windowOfBills,
      ),
    );
    show();
    expect(screen.getByText("Atualizando…")).toBeTruthy();
    expect(screen.getByText("Carregando…")).toBeTruthy();
    expect(await screen.findByText(/R\$\s*150,00/)).toBeTruthy();
    expect(await screen.findByText("1 conta na janela")).toBeTruthy();
    expect(screen.getByText("01/11/2026 a 08/12/2026")).toBeTruthy();
    expect(screen.queryByText(/900,00/)).toBeNull();
  });

  it.each([
    ["100", null, "100,00", "Só há entradas registradas."],
    [null, "100", "100,00", "Só há saídas registradas."],
    [null, null, null, "Sem lançamentos realizados"],
  ])(
    "labels partial and empty recorded data (%s / %s)",
    async (realizedIncome, realizedExpenses, magnitude, label) => {
      api.request.mockImplementation((url: string) =>
        Promise.resolve(
          url.startsWith("/api/finance-overview")
            ? {
                summary: {
                  realizedIncome,
                  realizedExpenses,
                  recordedBalance: null,
                },
              }
            : { ...windowOfBills, overdue: [], upcoming: [] },
        ),
      );
      show();
      expect(await screen.findByText(label)).toBeTruthy();
      if (magnitude) {
        const pattern = realizedExpenses ? /-R\$\s*100,00/ : /^R\$\s*100,00/;
        expect(screen.getByText(pattern)).toBeTruthy();
      }
      expect(await screen.findByText("Nenhuma na janela")).toBeTruthy();
    },
  );

  it("distinguishes missing bill coverage and never mixes months", async () => {
    api.request.mockImplementation((url: string) =>
      Promise.resolve(
        url.startsWith("/api/finance-overview")
          ? {
              summary: {
                realizedIncome: null,
                realizedExpenses: null,
                recordedBalance: null,
              },
            }
          : windowOfBills,
      ),
    );
    show("2026-10");
    expect(await screen.findByText("Fora da janela de contas")).toBeTruthy();
    expect(screen.queryByText("Nenhuma na janela")).toBeNull();
    expect(api.request).toHaveBeenCalledWith(
      "/api/finance-overview?month=2026-10",
      undefined,
      expect.any(String),
    );
  });

  it("handles both read failures without replacing them with zero", async () => {
    api.request.mockRejectedValue(new Error("Test"));
    show();
    expect(await screen.findAllByText("Não carregou")).toHaveLength(2);
    expect(screen.queryByText(/R\$/)).toBeNull();
  });

  it("shows the plural when two distinct occurrences are due", async () => {
    api.request.mockImplementation((url: string) =>
      Promise.resolve(
        url.startsWith("/api/finance-overview")
          ? {
              summary: {
                realizedIncome: "50",
                realizedExpenses: "50",
                recordedBalance: "0",
              },
            }
          : {
              ...windowOfBills,
              overdue: [bill, { ...bill, dueDate: "2026-11-11" }],
            },
      ),
    );
    show();
    expect(await screen.findByText("2 contas na janela")).toBeTruthy();
    expect(screen.getByText(/R\$\s*0,00/)).toBeTruthy();
  });
});

// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ request: vi.fn() }));
const supportView = vi.hoisted(() => ({ active: false }));
vi.mock("@/lib/api-client", () => ({ apiRequest: api.request }));
vi.mock("@/components/app-shell", () => ({
  useAdminSupportView: () => supportView.active,
}));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
  }: {
    href: string;
    children: React.ReactNode;
  }) => <a href={href}>{children}</a>,
}));

import {
  DashboardFinancesCard,
  useDashboardFinanceOverview,
} from "@/app/(private)/_components/dashboard-finances-card";

function FinancesHarness({ offerFirstEntry }: { offerFirstEntry?: boolean }) {
  return (
    <DashboardFinancesCard
      query={useDashboardFinanceOverview()}
      offerFirstEntry={offerFirstEntry}
    />
  );
}

function renderCard(offerFirstEntry?: boolean) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <FinancesHarness offerFirstEntry={offerFirstEntry} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  supportView.active = false;
});

describe("DashboardFinancesCard", () => {
  it.each([false, true])(
    "uses a direct form shortcut only outside read-only support (%s)",
    async (readOnly) => {
      supportView.active = readOnly;
      api.request.mockResolvedValue({ summary: { completeness: "no_data" } });
      renderCard(true);

      await screen.findByText("Comece por aqui");
      expect(
        screen
          .getByRole("link", {
            name: readOnly ? "Abrir Finanças" : "Registrar lançamento",
          })
          .getAttribute("href"),
      ).toBe(readOnly ? "/financas" : "/financas?novo=lancamento");
      expect(screen.getAllByRole("link")).toHaveLength(1);
    },
  );

  it("loads a compact summary independently and links to Finanças", async () => {
    api.request.mockResolvedValue({
      summary: {
        expectedIncome: "3800.00",
        realizedIncome: "3400.00",
        expectedExpenses: "1300.00",
        realizedExpenses: "1200.00",
        expectedBalance: "-2500.00",
        recordedBalance: "-2200.00",
        completeness: "recorded_only",
      },
    });
    renderCard();

    expect(await screen.findByText("Já entrou", { exact: true })).toBeTruthy();
    expect(screen.getByText("Já entrou").parentElement?.textContent).toContain(
      "3.400,00",
    );
    expect(screen.getByText("Já saiu").parentElement?.textContent).toContain(
      "1.200,00",
    );
    expect(screen.getByText("Não é saldo do banco.")).toBeTruthy();
    expect(
      screen.getByText("Resultado do mês").parentElement?.textContent,
    ).toContain("2.200,00");
    expect(screen.getByText("Negativo")).toBeTruthy();
    expect(screen.getByText(/2\.200,00/).className).toContain(
      "text-status-danger",
    );
    expect(screen.queryByText("Entradas previstas")).toBeNull();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Ver previsão" }));
    expect(
      screen.getByText("Entradas previstas").parentElement?.textContent,
    ).toContain("3.800,00");
    expect(
      screen.getByText("Saídas previstas").parentElement?.textContent,
    ).toContain("1.300,00");
    expect(screen.getByText(/2\.500,00/).className).toContain(
      "text-status-danger",
    );
    expect(
      screen.getByRole("link", { name: "Abrir Finanças" }).getAttribute("href"),
    ).toBe("/financas");
    expect(api.request).toHaveBeenCalledWith(
      expect.stringMatching(/^\/api\/finance-overview\?month=\d{4}-\d{2}$/),
      undefined,
      "Não foi possível carregar o resumo financeiro.",
    );
  });

  it.each([
    { amount: "800.00", label: "Positivo", tone: "text-status-success" },
    { amount: "0.00", label: "Zerado", tone: "text-muted-foreground" },
  ])(
    "marks a recorded $label without treating null as zero",
    async ({ amount, label, tone }) => {
      api.request.mockResolvedValue({
        summary: {
          expectedIncome: null,
          realizedIncome: "0.00",
          expectedExpenses: null,
          realizedExpenses: null,
          expectedBalance: null,
          recordedBalance: amount,
          completeness: "recorded_only",
        },
      });
      renderCard();

      expect(await screen.findByText(label)).toBeTruthy();
      const outcome = screen.getByText("Resultado do mês").parentElement!;
      expect(outcome.querySelector("dd")?.classList.contains(tone)).toBe(true);
      const inflow = screen.getByText("Já entrou").parentElement!;
      const outflow = screen.getByText("Já saiu").parentElement!;
      expect(inflow.querySelector("dd")?.textContent).toMatch(/0,00/);
      expect(inflow.querySelector("svg")?.getAttribute("aria-hidden")).toBe(
        "true",
      );
      expect(outflow.querySelector("dd")?.textContent).toBe("Sem registro");
      expect(outflow.querySelector("svg")?.getAttribute("aria-hidden")).toBe(
        "true",
      );
      expect(screen.queryByRole("button", { name: "Ver previsão" })).toBeNull();
    },
  );

  it("shows an inline retry when the independent overview request fails", async () => {
    const user = userEvent.setup();
    api.request.mockRejectedValueOnce(new Error("Resumo indisponível"));
    api.request.mockResolvedValueOnce({
      summary: {
        expectedIncome: null,
        realizedIncome: "900.00",
        expectedExpenses: null,
        realizedExpenses: null,
        expectedBalance: null,
        recordedBalance: null,
        completeness: "recorded_only",
      },
    });
    renderCard();

    expect(await screen.findByText("Resumo indisponível")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /Tentar novamente/ }));
    await waitFor(() => expect(api.request).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Já entrou", { exact: true })).toBeTruthy();
  });

  it("explains a new financial profile and support-mode read-only access", async () => {
    supportView.active = true;
    api.request.mockResolvedValue({
      summary: {
        expectedIncome: null,
        realizedIncome: null,
        expectedExpenses: null,
        realizedExpenses: null,
        expectedBalance: null,
        recordedBalance: null,
        completeness: "no_data",
      },
    });
    renderCard();

    expect(await screen.findByText("Comece por aqui")).toBeTruthy();
    expect(
      screen.queryByText("Registre entradas e saídas para acompanhar o mês."),
    ).toBeNull();
    expect(
      screen.getByText("Visualização de suporte: somente leitura."),
    ).toBeTruthy();
    expect(screen.queryByText("R$ 0,00")).toBeNull();
  });

  it("keeps missing realized values unavailable for an existing profile", async () => {
    api.request.mockRejectedValueOnce("network failure");
    api.request.mockResolvedValueOnce({
      summary: {
        expectedIncome: "3000.00",
        realizedIncome: null,
        expectedExpenses: "1200.00",
        realizedExpenses: null,
        expectedBalance: "1800.00",
        recordedBalance: null,
        completeness: "recorded_only",
      },
    });
    const user = userEvent.setup();
    renderCard();

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Não foi possível carregar o resumo financeiro.",
    );
    await user.click(screen.getByRole("button", { name: /Tentar novamente/ }));
    expect(await screen.findAllByText("Sem registro")).toHaveLength(3);
  });
});

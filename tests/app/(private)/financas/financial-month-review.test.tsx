// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FinancialMonthlyUpdate } from "@/app/(private)/financas/_components/financial-monthly-update";
import { FinancialAccountReconciliation } from "@/app/(private)/financas/_components/financial-account-reconciliation";
import { queryKeys } from "@/lib/query-keys";

const mocks = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/lib/api-client", async (original) => ({
  ...(await original<typeof import("@/lib/api-client")>()),
  apiRequest: mocks.api,
}));
vi.mock("@/components/portfolio-import", () => ({
  PortfolioImport: ({
    singleFile,
    onConfirmed,
  }: {
    singleFile?: boolean;
    onConfirmed: () => void;
  }) => (
    <button type="button" onClick={onConfirmed}>
      {singleFile ? "Confirmar B3 (um arquivo)" : "Outro fluxo"}
    </button>
  ),
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function setup(month = "2026-11") {
  const user = userEvent.setup();
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  const openBank = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <FinancialMonthlyUpdate month={month} onBankImport={openBank} />
    </QueryClientProvider>,
  );
  return { user, client, openBank };
}

const sourceDate = "2026-11-22T12:30:00.000Z";

it("invalidates the owner’s review after a B3 confirmation", async () => {
  mocks.api.mockImplementation(async (url) =>
    url.includes("month-evidence")
      ? { bank: null, b3: null }
      : { reviewedAt: null, changes: [], snapshot: "a".repeat(64) },
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const invalidated = vi.spyOn(client, "invalidateQueries");
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={client}>
      <FinancialMonthlyUpdate
        month="2026-11"
        ownerScope="owner-ficticio"
        onBankImport={() => {}}
      />
    </QueryClientProvider>,
  );
  await user.click(screen.getByRole("button", { name: "Importações do mês" }));
  await user.click(
    screen.getByRole("button", { name: "Importar arquivo da B3" }),
  );
  const importer = await screen.findByRole("dialog", { name: "Arquivo da B3" });
  await user.click(
    within(importer).getByRole("button", { name: "Confirmar B3 (um arquivo)" }),
  );
  expect(invalidated).toHaveBeenCalledWith({
    queryKey: [
      ...queryKeys.finances.all,
      "month-import-changes",
      "owner-ficticio",
      "2026-11",
    ],
  });
});

it("loads monthly review only when explicitly expanded", async () => {
  mocks.api.mockImplementation(async (url: string) =>
    url.includes("month-evidence")
      ? { bank: null, b3: null }
      : { reviewedAt: null, changes: [], snapshot: "a".repeat(64) },
  );
  const client = new QueryClient();
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={client}>
      <FinancialMonthlyUpdate
        month="2026-11"
        onBankImport={() => {}}
        ownerScope="owner-ficticio"
      />
    </QueryClientProvider>,
  );
  await user.click(screen.getByRole("button", { name: "Importações do mês" }));
  expect(
    screen.queryByRole("button", { name: "Marcar como revisado" }),
  ).toBeNull();
  expect(
    mocks.api.mock.calls.some(([url]) =>
      String(url).includes("import-changes"),
    ),
  ).toBe(false);
  await user.click(screen.getByText("Revisar importações"));
  expect(
    await screen.findByRole("button", { name: "Marcar como revisado" }),
  ).toBeTruthy();
  expect(
    mocks.api.mock.calls.some(([url]) =>
      String(url).includes("import-changes"),
    ),
  ).toBe(true);
});
describe("monthly source actions", () => {
  it("starts with bank, reports only dated signals and offers the optional B3 action", async () => {
    mocks.api
      .mockResolvedValueOnce({ bank: null, b3: null })
      .mockResolvedValueOnce({ bank: sourceDate, b3: null })
      .mockResolvedValueOnce({ bank: sourceDate, b3: sourceDate });
    const { user, client, openBank } = setup();
    expect(mocks.api).not.toHaveBeenCalled();
    await user.click(
      screen.getByRole("button", { name: "Importações do mês" }),
    );
    expect(screen.queryByText("Sem confirmação para este mês.")).toBeNull();
    expect(mocks.api.mock.calls[0][0]).toBe(
      "/api/financial-statement-import/month-evidence?month=2026-11",
    );
    await user.click(
      screen.getByRole("button", { name: "Importar extrato neste mês" }),
    );
    expect(openBank).toHaveBeenCalledOnce();
    await client.invalidateQueries({ queryKey: queryKeys.finances.all });
    expect(await screen.findByText("22/11/2026")).toBeTruthy();
    expect(screen.getByText("22/11/2026")).toBeTruthy();

    await user.click(
      screen.getByRole("button", { name: "Importar arquivo da B3" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Arquivo da B3" });
    await user.click(
      within(dialog).getByRole("button", { name: "Confirmar B3 (um arquivo)" }),
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Voltar ao mês" }),
    );
    expect(await screen.findAllByText("22/11/2026")).toHaveLength(2);
    expect(screen.queryByText("Próxima ação, se precisar.")).toBeNull();
  });

  it("starts with B3, keeps bank next after a reload and doesn't count a canceled or other-month import", async () => {
    mocks.api.mockResolvedValueOnce({ bank: null, b3: sourceDate });
    const { user, openBank } = setup();
    await user.click(
      screen.getByRole("button", { name: "Importações do mês" }),
    );
    await screen.findByText("22/11/2026");
    await user.click(
      screen.getByRole("button", { name: "Importar arquivo da B3" }),
    );
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Voltar ao mês",
      }),
    );
    expect(screen.getAllByText("22/11/2026")).toHaveLength(1);
    expect(mocks.api).toHaveBeenCalledTimes(1);
    await user.click(
      screen.getByRole("button", { name: "Importar extrato neste mês" }),
    );
    expect(openBank).toHaveBeenCalledOnce();
    cleanup();
    mocks.api.mockResolvedValueOnce({ bank: null, b3: null });
    const next = setup("2026-12");
    await next.user.click(
      screen.getByRole("button", { name: "Importações do mês" }),
    );
    expect(screen.queryByText("Sem confirmação para este mês.")).toBeNull();
    expect(screen.queryByText("22/11/2026")).toBeNull();
  });

  it("renders pending/errors separately from absence and can retry", async () => {
    let reject!: (error: Error) => void;
    mocks.api
      .mockImplementationOnce(
        () =>
          new Promise((_resolve, no) => {
            reject = no;
          }),
      )
      .mockResolvedValueOnce({ bank: null, b3: null });
    const { user, openBank } = setup();
    await user.click(
      screen.getByRole("button", { name: "Importações do mês" }),
    );
    expect(screen.getByText("Conferindo importações…")).toBeTruthy();
    reject(new Error("invalid"));
    expect(
      await screen.findByText(
        "Não deu para conferir o histórico. Você ainda pode importar.",
      ),
    ).toBeTruthy();
    await user.click(
      screen.getByRole("button", { name: "Importar extrato neste mês" }),
    );
    expect(openBank).toHaveBeenCalledOnce();
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(screen.queryByText("Sem confirmação para este mês.")).toBeNull();
  });
});

describe("review recorded balance", () => {
  it("keeps the form read-only in intent, compares zeros, and lists only the active account and period", async () => {
    const user = userEvent.setup();
    render(
      <FinancialAccountReconciliation
        month="2026-11"
        entries={[
          {
            id: "1",
            description: "Pix para mim",
            accountAlias: "Inter",
            actualDate: "2026-11-10",
            actualAmount: "10.00",
            kind: "EXPENSE",
          },
          {
            id: "2",
            description: "Crédito no outro banco",
            accountAlias: "Outro",
            actualDate: "2026-11-10",
            actualAmount: "10.00",
            kind: "INCOME",
          },
          {
            id: "3",
            description: "Estorno no Inter",
            accountAlias: "Inter",
            actualDate: "2026-11-10",
            actualAmount: "10.00",
            kind: "INCOME",
          },
        ]}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: "Conferir saldo do extrato" }),
    );
    expect(screen.getByText(/Escolha a conta/)).toBeTruthy();
    await user.selectOptions(screen.getByLabelText("Conta"), "inter");
    await user.type(
      screen.getByLabelText("Saldo inicial do extrato (R$)"),
      "0",
    );
    await user.type(screen.getByLabelText("Saldo final do extrato (R$)"), "0");
    expect(screen.getByRole("status").textContent).toContain(
      "Os valores batem",
    );
    const status = screen.getByRole("status");
    const limit = screen.getByText(/não comprova que todos os movimentos/);
    expect(status.getAttribute("aria-describedby")).toBe(limit.id);
    await user.click(
      screen.getByRole("button", { name: "Ver lançamentos da conta" }),
    );
    const rows = screen.getByRole("list", {
      name: "Lançamentos realizados no intervalo da conta",
    });
    expect(within(rows).getAllByRole("listitem")).toHaveLength(2);
    expect(within(rows).queryByText("Crédito no outro banco")).toBeNull();
    await user.click(
      screen.getByRole("button", { name: "Ocultar lançamentos" }),
    );
    expect(screen.queryByRole("list")).toBeNull();
    fireEvent.change(screen.getByLabelText("Saldo final do extrato (R$)"), {
      target: { value: "0,01" },
    });
    expect(screen.getByText(/^\+R\$\s*0,01$/)).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain(
      "Os valores não batem",
    );
    fireEvent.change(screen.getByLabelText("Data inicial"), {
      target: { value: "2026-11-11" },
    });
    fireEvent.change(screen.getByLabelText("Data final"), {
      target: { value: "2026-11-11" },
    });
    await user.click(
      screen.getByRole("button", { name: "Ver lançamentos da conta" }),
    );
    await waitFor(() =>
      expect(
        screen.getByText(/Nenhum lançamento realizado para essa conta/),
      ).toBeTruthy(),
    );
    expect(mocks.api).not.toHaveBeenCalled();
  });

  it("does not invent a bank account in a month without identified movements", async () => {
    render(<FinancialAccountReconciliation month="2026-11" entries={[]} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Conferir saldo do extrato" }),
    );
    expect(screen.getByText(/Nenhuma conta identificada/)).toBeTruthy();
  });
});

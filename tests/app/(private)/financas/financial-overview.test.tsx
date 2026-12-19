// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ request: vi.fn() }));
const state = vi.hoisted(() => ({
  supportView: false,
  achievementPrototype: false,
  owner: undefined as string | undefined,
  searchParams: "",
  replace: vi.fn(),
}));
vi.mock("@/lib/api-client", () => ({
  ApiError: class ApiError extends Error {
    constructor(
      message: string,
      readonly status = 0,
    ) {
      super(message);
      this.name = "ApiError";
    }
  },
  apiRequest: (url: string, ...args: unknown[]) => api.request(url, ...args),
}));
vi.mock("@/components/app-shell", () => ({
  useAdminSupportView: () => state.supportView,
  useShellAuthenticatedUserId: () => state.owner,
}));
vi.mock("@/components/achievements/achievement-host", async (load) => ({
  ...(await load<
    typeof import("@/components/achievements/achievement-host")
  >()),
  useAchievementExperience: () => (state.achievementPrototype ? {} : null),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(state.searchParams),
  useRouter: () => ({ replace: state.replace }),
}));

vi.mock(
  "@/app/(private)/financas/_components/financial-category-budgets",
  () => ({
    FinancialCategoryBudgets: () => null,
  }),
);

vi.mock("@/app/(private)/_components/dashboard-bills-card", () => ({
  DashboardBillsCard: () => <h2>Contas a pagar</h2>,
}));

import { FinancialOverview } from "@/app/(private)/financas/_components/financial-overview";
import { ApiError } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-keys";

const categoryId = "24e0fa40-0563-4e4e-a52e-64fab0e6f79f";
const noPortfolioHistory = {
  availablePeriods: [],
  history: [],
  selectedPeriod: null,
  untrackedManualPositionCount: 0,
  status: "no_history" as const,
  dateAlignment: "unavailable" as const,
  compositionCoverage: "unknown" as const,
  valuationMethodCoverage: "unknown" as const,
  current: null,
  previous: null,
  observedChangeCents: null,
  gapMonths: 0,
  flowSeparation: {
    status: "unavailable" as const,
    explanation: "Não é possível separar aportes e rendimentos.",
  },
};
const overview = {
  summary: {
    expectedIncome: null,
    realizedIncome: null,
    expectedExpenses: null,
    realizedExpenses: null,
    expectedBalance: null,
    recordedBalance: null,
    undatedRecurringRealizations: 0,
    completeness: "no_data" as const,
  },
  categoryBreakdown: { income: [], expenses: [] },
  entries: [],
  history: {
    months: Array.from({ length: 12 }, (_, index) => ({
      month: `2026-${String(index + 1).padStart(2, "0")}`,
      expectedIncome: null,
      realizedIncome: null,
      expectedExpenses: null,
      realizedExpenses: null,
      recordedBalance: null,
      completeness: "recorded_only" as const,
    })),
    completeness: "recorded_only" as const,
    explanation: "Histórico de registros salvos.",
  },
  categories: [
    { id: categoryId, kind: "EXPENSE" as const, name: "Moradia", active: true },
  ],
};
function deferredOverview() {
  let resolve!: (value: typeof overview) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<typeof overview>((accept, fail) => {
    resolve = accept;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function renderFinance() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return {
    ...render(
      <QueryClientProvider client={client}>
        <FinancialOverview />
      </QueryClientProvider>,
    ),
    client,
  };
}

beforeEach(() => {
  state.owner = undefined;
  state.achievementPrototype = false;
  api.request.mockImplementation((url: string) => {
    if (url.startsWith("/api/finance-overview"))
      return Promise.resolve(overview);
    if (url.startsWith("/api/financial-recurrences"))
      return Promise.resolve({ recurrences: [], recurrenceOccurrences: [] });
    if (url.startsWith("/api/portfolio/monthly-review"))
      return Promise.resolve(noPortfolioHistory);
    return Promise.resolve({});
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
  state.supportView = false;
  state.searchParams = "";
  window.history.replaceState(null, "", "/financas");
});

async function revealPlanning(user: ReturnType<typeof userEvent.setup>) {
  const button = screen.getByRole("button", {
    name: /^(Planejar para depois|Planejamento)$/,
  });
  if (button.getAttribute("aria-expanded") === "false")
    await user.click(button);
}

async function revealRecurrence(user: ReturnType<typeof userEvent.setup>) {
  const button = screen.getByRole("button", {
    name: /^(Esta conta|Este recebimento) se repete\?$/,
  });
  if (button.getAttribute("aria-expanded") === "false")
    await user.click(button);
}

describe("FinancialOverview", () => {
  it("shows one recorded summary and distinguishes a real zero from missing values", async () => {
    state.searchParams = "mes=2026-10";
    api.request.mockImplementation((url: string) =>
      Promise.resolve(
        url.startsWith("/api/finance-overview")
          ? {
              ...overview,
              month: "2026-10",
              summary: {
                ...overview.summary,
                realizedIncome: "0.00",
                completeness: "recorded_only",
              },
            }
          : noPortfolioHistory,
      ),
    );
    renderFinance();
    const summary = within(
      screen.getByRole("region", { name: "Resumo do mês" }),
    );
    expect(await summary.findByText(/R\$\s0,00/)).toBeTruthy();
    expect(summary.getAllByText("Sem registro")).toHaveLength(2);
    expect(
      screen.getAllByRole("heading", { name: "Resumo do mês" }),
    ).toHaveLength(1);
    expect(
      screen.queryByRole("heading", { name: "Fechamento do mês" }),
    ).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      summary.getByText("Lançamentos registrados, não saldo bancário."),
    ).toBeTruthy();
  });

  it("keeps the real month structure before the summary and during the later portfolio request", async () => {
    state.owner = "owner-a";
    state.searchParams = "mes=2026-10";
    const initial = deferredOverview();
    const portfolio = new Promise<typeof noPortfolioHistory>(() => {});
    api.request.mockImplementation((url: string) =>
      url.startsWith("/api/finance-overview")
        ? initial.promise
        : url.startsWith("/api/portfolio/monthly-review")
          ? portfolio
          : Promise.resolve({}),
    );
    renderFinance();
    expect(screen.getByRole("heading", { name: "Fluxo do mês" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Importar extrato" }),
    ).toBeTruthy();
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: /Baixar CSV/ })
        .disabled,
    ).toBe(true);
    expect(
      screen.queryByRole("button", { name: "Conferir saldo do extrato" }),
    ).toBeNull();
    expect(
      screen.getByRole<HTMLButtonElement>("button", {
        name: "Simular mudança no mês",
      }).disabled,
    ).toBe(true);
    expect(
      screen.queryByRole("button", { name: "Conferir extratos" }),
    ).toBeNull();
    const entries = screen.getByRole("heading", {
      name: "Lançamentos e vencimentos",
    });
    const close = screen.getByRole("heading", { name: "Resumo do mês" });
    const history = screen.getByRole("heading", {
      name: "Histórico realizado",
    });
    const review = screen.getByText("Evolução da carteira");
    const reviewStatus = screen.getByRole("status", {
      name: "Carregando revisão mensal da carteira",
    });
    expect(screen.getByText("Entradas realizadas")).toBeTruthy();
    expect(screen.getByText("Carregando os dados deste mês…")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Saídas" })).toBeTruthy();
    expect(
      screen.queryByText(/Nenhum lançamento ou vencimento neste mês/),
    ).toBeNull();
    expect(screen.queryByText(/Ainda não há dados realizados/)).toBeNull();
    expect(
      api.request.mock.calls.some(([url]) =>
        url.startsWith("/api/portfolio/monthly-review"),
      ),
    ).toBe(false);
    await act(async () => initial.resolve(overview));
    expect(
      await screen.findByText("Nenhum lançamento ou vencimento neste mês."),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Lançamentos e vencimentos" }),
    ).toBe(entries);
    expect(screen.getByRole("heading", { name: "Resumo do mês" })).toBe(close);
    expect(screen.getByRole("heading", { name: "Histórico realizado" })).toBe(
      history,
    );
    expect(screen.getByText("Evolução da carteira")).toBe(review);
    expect(
      screen.getByRole("status", {
        name: "Carregando revisão mensal da carteira",
      }),
    ).toBe(reviewStatus);
    expect(screen.getByText("Ainda não há registros neste mês.")).toBeTruthy();
    expect(screen.queryByText("Carregando os dados deste mês…")).toBeNull();
  });

  it("removes old numbers while changing months and leaves an actionable error without skeletons", async () => {
    state.searchParams = "mes=2026-10";
    const september = deferredOverview();
    api.request.mockImplementation((url: string) => {
      if (url.includes("month=2026-09")) return september.promise;
      if (url.startsWith("/api/finance-overview"))
        return Promise.resolve({
          ...overview,
          month: "2026-10",
          summary: { ...overview.summary, realizedIncome: "123.77" },
        });
      return Promise.resolve(noPortfolioHistory);
    });
    renderFinance();
    expect((await screen.findAllByText(/123,77/)).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Mês anterior" }));
    expect(
      await screen.findByText("Carregando os dados deste mês…"),
    ).toBeTruthy();
    expect(screen.queryAllByText(/123,77/)).toHaveLength(0);
    expect(
      screen.getByRole("heading", { name: "Lançamentos e vencimentos" }),
    ).toBeTruthy();
    await act(async () =>
      september.reject(new ApiError("Setembro indisponível", 503)),
    );
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Setembro indisponível",
    );
    expect(
      screen.getByRole("button", { name: "Tentar novamente" }),
    ).toBeTruthy();
    expect(screen.queryByText("Carregando os dados deste mês…")).toBeNull();
    expect(screen.queryAllByText(/123,77/)).toHaveLength(0);
  });
  it("does not show previous-owner amounts while the same month is loading for a new owner", async () => {
    state.owner = "owner-a";
    const newer = deferredOverview();
    api.request.mockImplementation(
      (url: string, init?: { headers?: Record<string, string> }) => {
        if (!url.startsWith("/api/finance-overview"))
          return Promise.resolve(noPortfolioHistory);
        if (init?.headers?.["x-finance-expected-owner"] === "owner-b")
          return newer.promise;
        return Promise.resolve({
          ...overview,
          summary: { ...overview.summary, realizedIncome: "987.66" },
        });
      },
    );
    const view = renderFinance();
    expect(
      screen.getByRole("heading", { name: "Contas a pagar" }),
    ).toBeTruthy();
    expect((await screen.findAllByText(/987,66/)).length).toBeGreaterThan(0);
    state.owner = "owner-b";
    view.rerender(
      <QueryClientProvider client={view.client}>
        <FinancialOverview />
      </QueryClientProvider>,
    );
    expect(
      await screen.findByText("Carregando os dados deste mês…"),
    ).toBeTruthy();
    expect(screen.queryAllByText(/987,66/)).toHaveLength(0);
    await act(async () => newer.resolve(overview));
    expect(
      await screen.findByText("Nenhum lançamento ou vencimento neste mês."),
    ).toBeTruthy();
    expect(screen.queryAllByText(/987,66/)).toHaveLength(0);
  });

  it("keeps the chosen month in the URL and restores direct-link focus through browser history", async () => {
    state.searchParams = "mes=2027-01&lancamento=entry-1&origem=dashboard";
    api.request.mockImplementation((url: string) => {
      if (url === "/api/finance-overview?month=2027-01")
        return Promise.resolve({
          ...overview,
          entries: [
            {
              id: "entry-1",
              kind: "EXPENSE",
              description: "Conta de janeiro",
              categoryId,
              categoryName: "Moradia",
              expectedDate: null,
              expectedAmount: null,
              actualDate: "2027-01-10",
              actualAmount: "39.90",
            },
          ],
        });
      if (url.startsWith("/api/finance-overview"))
        return Promise.resolve(overview);
      if (url.startsWith("/api/portfolio/monthly-review"))
        return Promise.resolve(noPortfolioHistory);
      return Promise.resolve({ recurrences: [] });
    });
    window.history.replaceState(
      null,
      "",
      `/financas?${state.searchParams}#lancamentos`,
    );
    const user = userEvent.setup();
    const view = renderFinance();

    expect(await screen.findByText("janeiro de 2027")).toBeTruthy();
    expect(
      await screen.findByText("Mostrando o lançamento selecionado."),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Mês anterior" }));
    expect(await screen.findByText("dezembro de 2026")).toBeTruthy();
    expect(window.location.search).toBe("?mes=2026-12&origem=dashboard");
    expect(window.location.hash).toBe("#lancamentos");
    expect(
      screen.queryByText("Mostrando o lançamento selecionado."),
    ).toBeNull();

    window.history.back();
    await waitFor(() =>
      expect(window.location.search).toBe(`?${state.searchParams}`),
    );
    expect(await screen.findByText("janeiro de 2027")).toBeTruthy();
    expect(
      await screen.findByText("Mostrando o lançamento selecionado."),
    ).toBeTruthy();
    window.history.forward();
    await waitFor(() =>
      expect(window.location.search).toBe("?mes=2026-12&origem=dashboard"),
    );
    expect(await screen.findByText("dezembro de 2026")).toBeTruthy();
    expect(
      screen.queryByText("Mostrando o lançamento selecionado."),
    ).toBeNull();

    view.unmount();
    state.searchParams = window.location.search;
    renderFinance();
    expect(await screen.findByText("dezembro de 2026")).toBeTruthy();
  });

  it("prioritizes bills and entries before analysis, without the standalone installments simulator", async () => {
    renderFinance();
    const bills = await screen.findByRole("heading", {
      name: "Contas a pagar",
    });
    const entries = screen.getByRole("heading", {
      name: "Lançamentos e vencimentos",
    });
    const summary = screen.getByRole("heading", { name: "Resumo do mês" });
    const search = screen.getByRole("button", { name: "Buscar lançamento" });
    expect(
      screen.queryByRole("heading", { name: "Planejamento do mês" }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "Importar extrato" }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Importações do mês" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Conferir extratos" }),
    ).toBeNull();
    const analysis = screen.getByRole("heading", {
      name: "Análises e projeções",
    });
    const categories = screen.getByRole("heading", {
      name: "Categorias e limites",
    });
    const dailyOrder = [summary, bills, entries, search, categories, analysis];
    dailyOrder.slice(1).forEach((element, index) => {
      expect(
        dailyOrder[index].compareDocumentPosition(element) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });
    expect(
      screen.getByRole("region", { name: "Resumo do mês" }).textContent,
    ).toContain("não saldo bancário");
    expect(
      screen.getByRole("button", { name: "Importar extrato" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Novo lançamento" }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Simular compra parcelada" }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "Simular mudança no mês" }),
    ).toBeTruthy();
  });

  it("opens the existing new entry form from Dashboard without a mutation and consumes the intent on cancel", async () => {
    state.searchParams = "novo=lancamento&origem=dashboard";
    const user = userEvent.setup();
    renderFinance();
    expect(
      await screen.findByRole("dialog", { name: "Novo lançamento" }),
    ).toBeTruthy();
    expect(
      api.request.mock.calls.some(([, options]) => options?.method === "POST"),
    ).toBe(false);
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(
      screen.queryByRole("dialog", { name: "Novo lançamento" }),
    ).toBeNull();
    expect(state.replace).toHaveBeenCalledOnce();
    expect(state.replace).toHaveBeenCalledWith("/financas?origem=dashboard", {
      scroll: false,
    });
    await user.click(screen.getByRole("button", { name: "Novo lançamento" }));
    expect(
      await screen.findByRole("dialog", { name: "Novo lançamento" }),
    ).toBeTruthy();
  });

  it("uses local today for a new entry from the implicit finance month at midnight", async () => {
    const user = userEvent.setup();
    vi.setSystemTime(new Date(2027, 0, 1, 0, 10));
    state.searchParams = "";
    renderFinance();
    await user.click(screen.getByRole("button", { name: "Novo lançamento" }));
    const dialog = within(
      await screen.findByRole("dialog", { name: "Novo lançamento" }),
    );
    expect(dialog.getByLabelText("Quando?")).toHaveProperty(
      "value",
      "01/01/2027",
    );
    await user.click(dialog.getByRole("button", { name: "Cancelar" }));
    await user.click(screen.getByRole("button", { name: "Mês anterior" }));
    await user.click(screen.getByRole("button", { name: "Novo lançamento" }));
    expect(
      within(
        screen.getByRole("dialog", { name: "Novo lançamento" }),
      ).getByLabelText("Quando?"),
    ).toHaveProperty("value", "");
  });

  it("retries unavailable categories without resetting or submitting the open form", async () => {
    const user = userEvent.setup();
    const first = deferredOverview();
    const retry = deferredOverview();
    let reads = 0;
    api.request.mockImplementation((url: string, options?: RequestInit) => {
      if (url.startsWith("/api/finance-overview")) {
        reads++;
        if (reads === 1) return first.promise;
        if (reads === 2) return retry.promise;
        return Promise.resolve(overview);
      }
      if (url === "/api/financial-entries" && options?.method === "POST") {
        return Promise.resolve({ id: "fixture", actualDate: "2026-12-02" });
      }
      if (url.startsWith("/api/portfolio/monthly-review")) {
        return Promise.resolve(noPortfolioHistory);
      }
      return Promise.resolve({ recurrences: [], recurrenceOccurrences: [] });
    });
    renderFinance();
    await user.click(screen.getByRole("button", { name: "Novo lançamento" }));
    const dialog = within(await screen.findByRole("dialog"));
    const submit = dialog.getByRole("button", { name: "Salvar lançamento" });
    expect(dialog.getByText("Carregando categorias…")).toBeTruthy();
    expect(submit.hasAttribute("disabled")).toBe(true);
    expect(dialog.queryByRole("combobox", { name: "Categoria" })).toBeNull();
    await user.type(dialog.getByLabelText("Descrição"), "Compra fictícia");
    await user.type(dialog.getByLabelText("Valor (R$)"), "3990");
    await user.clear(dialog.getByLabelText("Quando?"));
    await user.type(dialog.getByLabelText("Quando?"), "02/12/2026");
    fireEvent.submit(submit.closest("form")!);

    first.reject(new Error("Sem conexão"));
    expect(
      await dialog.findByText("Não foi possível carregar as categorias."),
    ).toBeTruthy();
    expect(dialog.queryByText(/Não há categorias disponíveis/)).toBeNull();
    const retryButton = dialog.getByRole("button", {
      name: "Tentar novamente",
    });
    retryButton.focus();
    await user.keyboard("{Enter}");
    expect(await dialog.findByText("Carregando categorias…")).toBeTruthy();
    expect(submit.hasAttribute("disabled")).toBe(true);
    expect(dialog.getByDisplayValue("Compra fictícia")).toBeTruthy();
    expect(dialog.getByDisplayValue(/39,90/)).toBeTruthy();
    expect(dialog.getByDisplayValue("02/12/2026")).toBeTruthy();
    expect(reads).toBe(2);
    expect(
      api.request.mock.calls.filter(([, arg]) => arg?.method === "POST"),
    ).toHaveLength(0);

    retry.resolve(overview);
    await user.click(
      await dialog.findByRole("combobox", { name: "Categoria" }),
    );
    await user.click(await screen.findByRole("option", { name: "Moradia" }));
    await user.click(submit);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const writes = api.request.mock.calls.filter(
      ([, arg]) => arg?.method === "POST",
    );
    expect(writes).toHaveLength(1);
    expect(JSON.parse(String(writes[0][1]?.body))).toMatchObject({
      categoryId,
      description: "Compra fictícia",
      actualAmount: 39.9,
      actualDate: "2026-12-02",
    });
  });

  it("identifies a loaded list with no categories for this entry type", async () => {
    const user = userEvent.setup();
    api.request.mockImplementation((url: string) =>
      url.startsWith("/api/finance-overview")
        ? Promise.resolve({ ...overview, categories: [] })
        : Promise.resolve({ recurrences: [], recurrenceOccurrences: [] }),
    );
    renderFinance();
    await user.click(screen.getByRole("button", { name: "Novo lançamento" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(
      await dialog.findByText(
        "Não há categorias disponíveis para este tipo de lançamento.",
      ),
    ).toBeTruthy();
    expect(
      dialog.queryByRole("button", { name: "Tentar novamente" }),
    ).toBeNull();
    expect(
      dialog
        .getByRole("button", { name: "Salvar lançamento" })
        .hasAttribute("disabled"),
    ).toBe(true);
    expect(
      api.request.mock.calls.filter(([, arg]) => arg?.method === "POST"),
    ).toHaveLength(0);
  });

  it("does not refocus the ledger when a category's data recovers from a background error", async () => {
    state.owner = "test-owner";
    state.searchParams = "mes=2026-10";
    const overviewData = {
      ...overview,
      month: "2026-10",
      categoryBreakdown: {
        income: [],
        expenses: [{ categoryId, categoryName: "Moradia", amount: "80.00" }],
      },
      categoryContributions: {
        income: [],
        expenses: [
          {
            categoryId,
            entryId: "e1",
            description: "Aluguel",
            date: "2026-10-03",
            amount: "80.00",
            originalAmount: "80.00",
          },
          {
            categoryId,
            entryId: "e2",
            description: "Condomínio",
            date: "2026-10-04",
            amount: "40.00",
            originalAmount: "40.00",
          },
        ],
      },
    };
    let fail = false;
    api.request.mockImplementation((url: string) => {
      if (url.startsWith("/api/finance-overview")) {
        return fail
          ? Promise.reject(new ApiError("Falha temporária", 503))
          : Promise.resolve(overviewData);
      }
      if (url.startsWith("/api/portfolio/monthly-review"))
        return Promise.resolve(noPortfolioHistory);
      return Promise.resolve({});
    });
    const { client } = renderFinance();
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", { name: "Ver lançamentos de Moradia" }),
    );
    const heading = screen.getByRole("heading", {
      name: "Lançamentos e vencimentos",
    });
    expect(document.activeElement).toBe(heading);
    expect(screen.getByText(/Moradia .*2 lançamentos/)).toBeTruthy();
    const newEntry = screen.getByRole("button", { name: "Novo lançamento" });
    newEntry.focus();
    const queryKey = [
      ...queryKeys.finances.overview("2026-10"),
      { owner: state.owner },
    ];
    fail = true;
    await act(() => client.refetchQueries({ queryKey }));
    await waitFor(() =>
      expect(client.getQueryState(queryKey)?.status).toBe("error"),
    );
    expect(document.activeElement).toBe(newEntry);
    fail = false;
    await act(() => client.refetchQueries({ queryKey }));
    await waitFor(() =>
      expect(client.getQueryState(queryKey)?.status).toBe("success"),
    );
    expect(document.activeElement).toBe(newEntry);
  });

  it("opens net realized entries from the selected chart category and clears on month change", async () => {
    state.searchParams = "mes=2026-12&lancamento=not-here";
    const amount = { categoryId, categoryName: "Moradia", amount: "80.00" };
    const salary = {
      categoryId: "salary",
      categoryName: "Salário",
      amount: "200.00",
    };
    api.request.mockImplementation((url: string) =>
      url.startsWith("/api/finance-overview")
        ? Promise.resolve({
            ...overview,
            categoryBreakdown: { income: [salary], expenses: [amount] },
            categoryContributions: {
              income: [
                {
                  categoryId: "salary",
                  entryId: "e1",
                  description: "Salário recebido",
                  date: "2026-12-02",
                  amount: "200.00",
                  originalAmount: "200.00",
                },
              ],
              expenses: [
                {
                  categoryId,
                  entryId: "e2",
                  description: "Aluguel pago",
                  date: "2026-12-03",
                  amount: "80.00",
                  originalAmount: "100.00",
                },
              ],
            },
          })
        : Promise.resolve({ recurrences: [], recurrenceOccurrences: [] }),
    );
    const { client } = renderFinance();
    const user = userEvent.setup();
    const entry = await screen.findByRole("button", {
      name: "Ver lançamentos de Moradia",
    });
    entry.focus();
    await user.keyboard("{Enter}");
    const rows = within(
      await screen.findByRole("list", { name: "Lançamentos desta categoria" }),
    );
    expect(rows.getByText("Aluguel pago")).toBeTruthy();
    expect(rows.getByText(/Após estornos/)).toBeTruthy();
    expect(screen.getByText(/Moradia .*1 lançamento/)).toBeTruthy();
    expect(rows.queryByText("Salário recebido")).toBeNull();
    const heading = screen.getByRole("heading", {
      name: "Lançamentos e vencimentos",
    });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    await user.click(
      screen.getByRole("button", { name: "Ver todos os lançamentos" }),
    );
    expect(
      screen.queryByRole("list", { name: "Lançamentos desta categoria" }),
    ).toBeNull();
    await user.click(screen.getByRole("tab", { name: "Entradas" }));
    await user.click(
      screen.getByRole("button", { name: "Ver lançamentos de Salário" }),
    );
    expect(
      within(
        screen.getByRole("list", { name: "Lançamentos desta categoria" }),
      ).getByText("Salário recebido"),
    ).toBeTruthy();
    await act(async () => {
      client.setQueryData(queryKeys.finances.overview("2026-12"), overview);
    });
    expect(
      await screen.findByText(
        "Nenhum lançamento realizado nesta categoria neste mês.",
      ),
    ).toBeTruthy();
    expect(screen.getByText(/Salário .*0 lançamentos/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /mês anterior/i }));
    await waitFor(() =>
      expect(
        screen.queryByRole("list", { name: "Lançamentos desta categoria" }),
      ).toBeNull(),
    );
    expect(
      api.request.mock.calls.some(([, init]) => Boolean(init?.method)),
    ).toBe(false);
  });

  it("keeps exact-month closing and filters while a refetch fails, then recovers", async () => {
    state.owner = "owner-a";
    state.searchParams = "mes=2026-10";
    let response: "ok" | "offline" | "denied" = "ok";
    api.request.mockImplementation((url: string) => {
      if (!url.startsWith("/api/finance-overview"))
        return Promise.resolve(noPortfolioHistory);
      if (url.endsWith("2026-09"))
        return Promise.reject(new ApiError("Setembro indisponível", 503));
      if (response === "offline")
        return Promise.reject(new ApiError("Sem conexão", 503));
      if (response === "denied")
        return Promise.reject(new ApiError("Acesso mudou", 403));
      return Promise.resolve({ ...overview, month: "2026-10" });
    });
    const { client } = renderFinance();
    const close = () => screen.queryByText("Resumo do mês", { exact: true });
    await screen.findByText("Nenhum lançamento ou vencimento neste mês.");
    const key = [
      ...queryKeys.finances.overview("2026-10"),
      { owner: "owner-a" },
    ];
    response = "offline";
    await act(() => client.invalidateQueries({ queryKey: key }));
    expect(await screen.findByText(/podem estar desatualizados/)).toBeTruthy();
    expect(close()).toBeTruthy();
    expect(api.request).toHaveBeenCalledWith(
      "/api/finance-overview?month=2026-10",
      { headers: { "x-finance-expected-owner": "owner-a" } },
      expect.any(String),
    );
    response = "ok";
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    await waitFor(() =>
      expect(screen.queryByText(/podem estar desatualizados/)).toBeNull(),
    );
    expect(close()).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /mês anterior/i }));
    expect(await screen.findByText("Setembro indisponível")).toBeTruthy();
    expect(close()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /próximo mês/i }));
    await waitFor(() => expect(close()).toBeTruthy());
    response = "denied";
    await act(() => client.invalidateQueries({ queryKey: key }));
    expect(await screen.findByText("Acesso mudou")).toBeTruthy();
    expect(close()).toBeNull();
    response = "offline";
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(await screen.findByText("Sem conexão")).toBeTruthy();
    expect(close()).toBeNull();
  });

  it("opens the month and focuses the exact account linked from the dashboard", async () => {
    state.searchParams = "mes=2027-01&lancamento=only-this";
    const entry = {
      id: "only-this",
      kind: "EXPENSE",
      description: "Conta indicada",
      categoryId,
      categoryName: "Moradia",
      expectedDate: "2027-01-04",
      expectedAmount: "20.00",
      actualAmount: null,
      actualDate: null,
    };
    api.request.mockImplementation((url: string) =>
      url === "/api/finance-overview?month=2027-01"
        ? Promise.resolve({
            ...overview,
            entries: [
              entry,
              { ...entry, id: "other", description: "Outra conta" },
            ],
          })
        : Promise.resolve({}),
    );
    renderFinance();
    const user = userEvent.setup();
    expect(
      await screen.findByText("Mostrando o lançamento selecionado."),
    ).toBeTruthy();
    expect(screen.getByText("Conta indicada")).toBeTruthy();
    expect(screen.queryByText("Outra conta")).toBeNull();
    const heading = screen.getByRole("heading", {
      name: "Lançamentos e vencimentos",
    });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    await user.click(
      screen.getByRole("button", { name: "Ver todos os lançamentos" }),
    );
    expect(await screen.findByText("Outra conta")).toBeTruthy();
  });

  it("selects a payable from client-side navigation without remounting Finanças", async () => {
    const due = {
      id: "bill",
      kind: "EXPENSE",
      description: "Conta fictícia",
      categoryId,
      categoryName: "Moradia",
      expectedAmount: "22.00",
      expectedDate: "2027-01-10",
      actualAmount: null,
      actualDate: null,
    };
    api.request.mockImplementation((url: string) =>
      url.startsWith("/api/finance-overview")
        ? Promise.resolve({
            ...overview,
            entries: [
              due,
              { ...due, id: "other", description: "Outra conta fictícia" },
            ],
          })
        : Promise.resolve({}),
    );
    const { client, rerender } = renderFinance();
    await screen.findByText("Outra conta fictícia");
    state.searchParams = "mes=2027-01&lancamento=bill";
    rerender(
      <QueryClientProvider client={client}>
        <FinancialOverview />
      </QueryClientProvider>,
    );
    expect(
      await screen.findByText("Mostrando o lançamento selecionado."),
    ).toBeTruthy();
    expect(screen.queryByText("Outra conta fictícia")).toBeNull();
    const user = userEvent.setup();
    await user.click(
      screen.getByRole("button", { name: "Registrar pagamento" }),
    );
    const payment = await screen.findByRole("dialog", {
      name: "Registrar realização",
    });
    expect(within(payment).getByText(/não movimenta dinheiro/)).toBeTruthy();
    await user.click(within(payment).getByRole("button", { name: "Cancelar" }));
    expect(
      screen.queryByRole("dialog", { name: "Registrar realização" }),
    ).toBeNull();

    state.searchParams = "mes=2027-01";
    rerender(
      <QueryClientProvider client={client}>
        <FinancialOverview />
      </QueryClientProvider>,
    );
    // Reopening the same link after clearing it must still work.
    await user.click(
      screen.getByRole("button", { name: "Ver todos os lançamentos" }),
    );
    expect(await screen.findByText("Outra conta fictícia")).toBeTruthy();
    state.searchParams = "mes=2027-01&lancamento=bill";
    rerender(
      <QueryClientProvider client={client}>
        <FinancialOverview />
      </QueryClientProvider>,
    );
    expect(
      await screen.findByRole("button", { name: "Registrar pagamento" }),
    ).toBeTruthy();
  });

  it("closes manually opened recurrences without replacing the finance URL", async () => {
    state.searchParams = "mes=2027-01";
    renderFinance();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Recorrências" }));
    expect(
      await screen.findByRole("dialog", { name: "Gerenciar recorrências" }),
    ).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "Gerenciar recorrências" }),
    ).toBeNull();
    expect(state.replace).not.toHaveBeenCalled();
  });

  it("opens a linked recurrence by itself and allows seeing the other models", async () => {
    state.searchParams = "mes=2027-01&gerenciar=recorrencias&recorrencia=one";
    const recurrence = {
      id: "one",
      kind: "EXPENSE",
      description: "Conta recorrente indicada",
      categoryId,
      amount: "20.00",
      frequency: "MONTHLY",
      firstDueDate: "2027-01-04",
      essential: false,
      active: true,
    };
    api.request.mockImplementation((url: string) => {
      if (url.startsWith("/api/finance-overview"))
        return Promise.resolve(overview);
      if (url === "/api/financial-recurrences?month=2027-01")
        return Promise.resolve({
          recurrences: [
            recurrence,
            { ...recurrence, id: "two", description: "Outra recorrência" },
          ],
        });
      return Promise.resolve({});
    });
    renderFinance();
    const user = userEvent.setup();
    expect(await screen.findByText("Conta recorrente indicada")).toBeTruthy();
    expect(screen.queryByText("Outra recorrência")).toBeNull();
    await user.click(
      screen.getByRole("button", { name: "Ver todas as recorrências" }),
    );
    expect(await screen.findByText("Outra recorrência")).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "Gerenciar recorrências" }),
    ).toBeNull();
    expect(state.replace).toHaveBeenCalledWith("/financas?mes=2027-01", {
      scroll: false,
    });
  });

  it("gives a recoverable message when the linked recurrence no longer exists", async () => {
    state.searchParams =
      "mes=2027-99&gerenciar=recorrencias&recorrencia=missing";
    renderFinance();
    expect(
      await screen.findByText(/A recorrência não está mais disponível/),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Ver todas as recorrências" }),
    ).toBeTruthy();
  });

  it.each([true, false])(
    "shows actual import results and filters the recorded month (%s)",
    async (hasNew) => {
      vi.setSystemTime(new Date("2027-01-03T14:00:00Z"));
      const entry = (id: string, actualDate: string, description: string) => ({
        id,
        kind: "EXPENSE",
        description,
        categoryId,
        categoryName: "Moradia",
        expectedDate: null,
        expectedAmount: null,
        actualDate,
        actualAmount: "12.00",
      });
      const entries = [
        entry("nov", "2026-11-14", "Compra novembro"),
        entry("dec", "2026-12-14", "Compra dezembro"),
        entry("other", "2026-12-15", "Não veio do arquivo"),
      ];
      const confirm = vi.fn().mockResolvedValue({
        importedCount: hasNew ? 2 : 0,
        alreadyImportedCount: 3,
        duplicateCount: 1,
        pendingReviewCount: 0,
        entriesByMonth: hasNew
          ? { "2026-10": ["removed"], "2026-11": ["nov"], "2026-12": ["dec"] }
          : {},
      });
      api.request.mockImplementation((url: string) => {
        if (url === "/api/financial-statement-import/confirm") return confirm();
        if (url.startsWith("/api/finance-overview")) {
          const period = url.split("=")[1];
          return Promise.resolve({
            ...overview,
            categories: [
              {
                id: categoryId,
                name: "Moradia",
                kind: "EXPENSE",
                active: true,
              },
            ],
            entries: entries.filter((item) =>
              item.actualDate.startsWith(period),
            ),
          });
        }
        if (url === "/api/financial-entries/upcoming-bills")
          return Promise.resolve({
            overdue: [],
            upcoming: [],
            overdueSince: "2026-12-04",
            through: "2027-01-10",
          });
        if (url.startsWith("/api/portfolio/monthly-review"))
          return Promise.resolve(noPortfolioHistory);
        return Promise.resolve({ recurrences: [] });
      });
      const fetchMock = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            hash: "a".repeat(64),
            rows: [
              {
                sourceRow: 2,
                kind: "EXPENSE",
                description: "Simulação",
                actualDate: "2026-12-14",
                amount: 12,
                errors: [],
                categoryId,
                possibleDuplicate: false,
              },
            ],
          }),
        ),
      );
      vi.stubGlobal("fetch", fetchMock);
      try {
        renderFinance();
        const user = userEvent.setup();
        await user.click(
          await screen.findByRole("button", { name: "Importar extrato" }),
        );
        fireEvent.change(
          screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
          {
            target: {
              files: [
                new File(["synthetic"], "teste.csv", { type: "text/csv" }),
              ],
            },
          },
        );
        const importButton = await screen.findByRole("button", {
          name: "Confirmar importação",
        });
        expect(confirm).not.toHaveBeenCalled();
        await user.click(importButton);
        expect(
          await screen.findByRole("heading", { name: "Importação concluída" }),
        ).toBeTruthy();
        expect(
          screen.getByText("Já existiam ou foram associados").nextElementSibling
            ?.textContent,
        ).toBe("4");
        if (hasNew) {
          const importMonth = screen.getByRole("combobox", {
            name: "Mês dos registros",
          });
          const chooseMonth = async (
            trigger: HTMLElement,
            monthLabel: string,
          ) => {
            await user.click(trigger);
            await user.click(
              await screen.findByRole("option", { name: monthLabel }),
            );
          };
          expect(importMonth.textContent).toBe("dezembro de 2026");
          await chooseMonth(importMonth, "novembro de 2026");
          expect(
            await screen.findByText("Fora da janela de contas"),
          ).toBeTruthy();
          await chooseMonth(importMonth, "dezembro de 2026");
          await user.click(
            screen.getByRole("button", { name: "Conferir lançamentos" }),
          );
          expect(await screen.findByText("Compra dezembro")).toBeTruthy();
          expect(screen.queryByText("Não veio do arquivo")).toBeNull();
          const periodSelect = screen.getByRole("combobox", {
            name: "Mês da importação",
          });
          expect(periodSelect.textContent).toBe("dezembro de 2026");
          await chooseMonth(periodSelect, "novembro de 2026");
          expect(await screen.findByText("Compra novembro")).toBeTruthy();
          await chooseMonth(
            screen.getByRole("combobox", { name: "Mês da importação" }),
            "outubro de 2026",
          );
          expect(
            await screen.findByText(
              "Nenhum lançamento desta importação está disponível neste mês.",
            ),
          ).toBeTruthy();
          await chooseMonth(
            screen.getByRole("combobox", { name: "Mês da importação" }),
            "dezembro de 2026",
          );
          await screen.findByText("Compra dezembro");
          await user.click(
            screen.getByRole("button", { name: "Ver todos os lançamentos" }),
          );
          expect(await screen.findByText("Não veio do arquivo")).toBeTruthy();
        } else {
          expect(
            screen.queryByRole("button", { name: "Conferir lançamentos" }),
          ).toBeNull();
          await user.click(screen.getByRole("button", { name: "Fechar" }));
          expect(
            screen.queryByRole("heading", { name: "Importação concluída" }),
          ).toBeNull();
        }
        expect(confirm).toHaveBeenCalledTimes(1);
      } finally {
        vi.unstubAllGlobals();
      }
    },
  );

  it("keeps the search after a failure and opens the selected month", async () => {
    vi.setSystemTime(new Date("2027-01-03T14:00:00Z"));
    const example = {
      id: "old-a",
      kind: "EXPENSE",
      description: "Compra de outro mês",
      categoryId,
      categoryName: "Moradia",
      expectedDate: null,
      expectedAmount: null,
      actualDate: "2026-12-12",
      actualAmount: "39.90",
    };
    let attempts = 0;
    api.request.mockImplementation((url: string, options?: RequestInit) => {
      if (url === "/api/financial-entries/search") {
        expect(JSON.parse(String(options?.body))).toEqual({
          term: "Compra",
          page: 1,
        });
        if (++attempts === 1)
          return Promise.reject(new ApiError("Busca indisponível", 503));
        return Promise.resolve({
          start: "2026-02-01",
          end: "2027-01-31",
          matches: [
            {
              id: example.id,
              description: example.description,
              date: example.actualDate,
              amount: example.actualAmount,
              category: "Moradia",
              basis: "actual",
            },
          ],
          hasMore: false,
        });
      }
      if (url === "/api/finance-overview?month=2026-12")
        return Promise.resolve({ ...overview, entries: [example] });
      if (url.startsWith("/api/finance-overview"))
        return Promise.resolve(overview);
      if (url.startsWith("/api/portfolio/monthly-review"))
        return Promise.resolve(noPortfolioHistory);
      return Promise.resolve({ recurrences: [] });
    });
    renderFinance();
    const user = userEvent.setup();
    const searchTrigger = screen.getByRole("button", {
      name: "Buscar lançamento",
    });
    searchTrigger.focus();
    await user.keyboard("{Enter}");
    await user.type(screen.getByLabelText("Descrição"), "Compra");
    await user.click(screen.getByRole("button", { name: "Buscar" }));
    expect(
      await screen.findByText("Não foi possível buscar os lançamentos."),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    const match = await screen.findByRole("button", {
      name: /Compra de outro mês/,
    });
    expect(
      api.request.mock.calls.some(
        ([url]) => url === "/api/finance-overview?month=2026-12",
      ),
    ).toBe(false);
    await user.click(match);
    expect(
      await screen.findByText("Mostrando o lançamento selecionado."),
    ).toBeTruthy();
    expect(screen.getByText("dezembro de 2026")).toBeTruthy();
    expect(screen.getByText(example.description)).toBeTruthy();
    expect(window.location.search).toBe("?mes=2026-12&lancamento=old-a");
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByRole("heading", { name: "Lançamentos e vencimentos" }),
      );
    });

    expect(attempts).toBe(2);

    const historyLength = window.history.length;
    await user.click(screen.getByRole("button", { name: "Buscar lançamento" }));
    const sameMatch = await screen.findByRole("button", {
      name: /Compra de outro mês/,
    });
    await user.click(sameMatch);
    expect(window.history.length).toBe(historyLength);
  });

  it.each(["panel", "finances", "removed"])(
    "locates a previous-year expense saved from %s only when requested",
    async (source) => {
      vi.setSystemTime(new Date("2026-01-01T14:00:00Z"));
      if (source === "panel") state.searchParams = "novo=lancamento";
      const user = userEvent.setup();
      const saved = {
        id: "retroactive-expense",
        kind: "EXPENSE",
        description: "Compra de teste",
        categoryName: "Moradia",
        categoryId,
        expectedDate: null,
        expectedAmount: null,
        actualDate: "2025-12-31",
        actualAmount: "39.90",
      };
      api.request.mockImplementation((url: string, options?: RequestInit) => {
        if (url === "/api/financial-entries" && options?.method === "POST") {
          return Promise.resolve(saved);
        }
        if (url === "/api/finance-overview?month=2025-12") {
          return Promise.resolve({
            ...overview,
            entries: [
              ...(source === "removed" ? [] : [saved]),
              { ...saved, id: "other", description: "Outro lançamento" },
            ],
          });
        }
        if (url.startsWith("/api/finance-overview")) {
          return Promise.resolve(overview);
        }
        if (url.startsWith("/api/portfolio/monthly-review")) {
          return Promise.resolve(noPortfolioHistory);
        }
        return Promise.resolve({ recurrences: [], recurrenceOccurrences: [] });
      });
      renderFinance();
      if (source !== "panel") {
        await user.click(
          await screen.findByRole("button", { name: "Novo lançamento" }),
        );
      }
      await screen.findByRole("dialog", { name: "Novo lançamento" });
      await user.type(screen.getByLabelText("Descrição"), saved.description);
      await user.click(screen.getByRole("combobox", { name: "Categoria" }));
      await user.click(await screen.findByRole("option", { name: "Moradia" }));
      await user.type(
        screen.getByLabelText("Valor (R$)", { selector: "#actual-amount" }),
        "3990",
      );
      await user.clear(screen.getByLabelText("Quando?"));
      await user.type(screen.getByLabelText("Quando?"), "31/12/2025");
      await user.click(
        screen.getByRole("button", { name: "Salvar lançamento" }),
      );

      expect(
        await screen.findByText("Lançamento salvo em dezembro de 2025."),
      ).toBeTruthy();
      expect(screen.getByText("janeiro de 2026")).toBeTruthy();
      expect(
        api.request.mock.calls.some(
          ([url]) => url === "/api/finance-overview?month=2025-12",
        ),
      ).toBe(false);
      await user.click(screen.getByRole("button", { name: "Ver lançamento" }));
      if (source === "removed") {
        expect(
          await screen.findByText(
            "O lançamento não está mais disponível neste mês.",
          ),
        ).toBeTruthy();
      } else {
        expect(
          await screen.findByRole("button", {
            name: "Ações para Compra de teste",
          }),
        ).toBeTruthy();
      }
      expect(screen.getByText("dezembro de 2025")).toBeTruthy();
      expect(document.activeElement).toBe(
        screen.getByRole("heading", { name: "Lançamentos e vencimentos" }),
      );
      expect(
        screen.queryByRole("button", { name: "Ações para Outro lançamento" }),
      ).toBeNull();
      await user.click(
        screen.getByRole("button", { name: "Ver todos os lançamentos" }),
      );
      expect(
        screen.getByRole("button", { name: "Ações para Outro lançamento" }),
      ).toBeTruthy();
      const writes = api.request.mock.calls.filter(
        ([url, request]) =>
          url === "/api/financial-entries" && request?.method === "POST",
      );
      expect(writes).toHaveLength(1);
      expect(JSON.parse(writes[0][1].body)).toMatchObject({
        actualDate: "2025-12-31",
      });
    },
    15_000,
  );

  it.each([false, true])(
    "exports only the chosen month and never in support view (%s)",
    async (support) => {
      state.supportView = support;
      state.searchParams = "mes=2026-12";
      const entry = {
        id: "entry-csv",
        kind: "EXPENSE",
        description: "Descrição de teste",
        categoryId,
        categoryName: "Moradia",
        actualAmount: "12.10",
        actualDate: "2026-12-15",
        expectedAmount: null,
        expectedDate: null,
      };
      api.request.mockImplementation((url: string) => {
        if (url.startsWith("/api/finance-overview"))
          return Promise.resolve({
            ...overview,
            entries: url.endsWith("2026-12")
              ? [entry, { ...entry, id: "fora", actualDate: "2026-11-10" }]
              : [],
          });
        if (url.startsWith("/api/portfolio/monthly-review"))
          return Promise.resolve(noPortfolioHistory);
        return Promise.resolve({ recurrences: [], recurrenceOccurrences: [] });
      });
      const click = vi
        .spyOn(HTMLAnchorElement.prototype, "click")
        .mockImplementation(() => {});
      const createObjectURL = vi.fn().mockReturnValue("blob:csv-for-test");
      const FakeURL = class extends URL {
        static createObjectURL = createObjectURL;
        static revokeObjectURL = vi.fn();
      };
      vi.stubGlobal("URL", FakeURL);
      try {
        renderFinance();
        const user = userEvent.setup();
        await screen.findByRole("heading", {
          name: "Lançamentos e vencimentos",
        });
        if (support) {
          expect(
            screen.queryByRole("button", { name: /Baixar CSV/ }),
          ).toBeNull();
        } else {
          const button = screen.getByRole("button", {
            name: /Baixar CSV · dezembro de 2026/i,
          });
          await user.click(button);
          expect(click).toHaveBeenCalledTimes(1);
          expect(createObjectURL.mock.calls[0][0].type).toBe(
            "text/csv;charset=utf-8",
          );
          await user.click(
            screen.getByRole("button", { name: "Mês anterior" }),
          );
          await waitFor(() =>
            expect(
              screen.getByRole("button", {
                name: /Baixar CSV · novembro de 2026/i,
              }),
            ).toHaveProperty("disabled", true),
          );
        }
        expect(
          api.request.mock.calls.every(([, options]) => !options?.method),
        ).toBe(true);
      } finally {
        click.mockRestore();
        vi.unstubAllGlobals();
      }
    },
  );

  it("copies only editable fields, saves once after a new date, and never changes the original", async () => {
    vi.setSystemTime(new Date("2026-12-10T14:00:00Z"));
    const user = userEvent.setup();
    const entry = {
      id: "original",
      kind: "EXPENSE",
      description: "Conta para copiar",
      categoryId,
      categoryName: "Moradia",
      expectedAmount: "50.00",
      expectedDate: "2026-12-01",
      actualAmount: "42.50",
      actualDate: "2026-12-02",
      recurrenceId: "rec-parent",
      accountAlias: "Origem",
      reviewStatus: "REVERSAL_PENDING",
    };
    let complete!: (result: unknown) => void;
    const pending = new Promise((resolve) => (complete = resolve));
    api.request.mockImplementation((url: string) => {
      if (url === "/api/financial-entries") return pending;
      if (url.startsWith("/api/finance-overview"))
        return Promise.resolve({ ...overview, entries: [entry] });
      if (url.startsWith("/api/portfolio/monthly-review"))
        return Promise.resolve(noPortfolioHistory);
      return Promise.resolve({ recurrences: [], recurrenceOccurrences: [] });
    });
    renderFinance();
    const action = await screen.findByRole("button", {
      name: "Ações para Conta para copiar",
    });
    action.focus();
    await user.keyboard("{Enter}");
    await user.click(
      await screen.findByRole("menuitem", { name: "Copiar lançamento" }),
    );
    let form = within(
      await screen.findByRole("dialog", { name: "Copiar lançamento" }),
    );
    expect(form.getByLabelText("Descrição")).toHaveProperty(
      "value",
      entry.description,
    );
    expect(form.getByLabelText("Valor (R$)")).toHaveProperty(
      "value",
      "R$ 42,50",
    );
    expect(form.getByLabelText("Quando?")).toHaveProperty("value", "");
    expect(
      form.getByRole("combobox", { name: "Categoria" }).textContent,
    ).toContain("Moradia");
    await user.click(form.getByRole("button", { name: "Salvar lançamento" }));
    expect(await form.findByText("Informe quando aconteceu.")).toBeTruthy();
    expect(
      api.request.mock.calls.filter(
        ([url]) => url === "/api/financial-entries",
      ),
    ).toHaveLength(0);
    await user.click(form.getByRole("button", { name: "Cancelar" }));
    await user.click(action);
    await user.click(
      await screen.findByRole("menuitem", { name: "Copiar lançamento" }),
    );
    form = within(
      await screen.findByRole("dialog", { name: "Copiar lançamento" }),
    );
    await user.clear(form.getByLabelText("Quando?"));
    await user.type(form.getByLabelText("Quando?"), "10/12/2026");
    await user.dblClick(
      form.getByRole("button", { name: "Salvar lançamento" }),
    );
    const writes = api.request.mock.calls.filter(
      ([url]) => url === "/api/financial-entries",
    );
    expect(writes).toHaveLength(1);
    expect(writes[0][1].method).toBe("POST");
    expect(JSON.parse(writes[0][1].body)).toEqual({
      kind: entry.kind,
      description: entry.description,
      categoryId,
      actualDate: "2026-12-10",
      actualAmount: 42.5,
      expectedAmount: null,
      expectedDate: null,
      recurrenceId: null,
    });
    complete({ id: "new", actualDate: "2026-12-10", expectedDate: null });
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Copiar lançamento" }),
      ).toBeNull(),
    );
  });

  it.each([
    ["inactive", "25.00", "R$ 25,00"],
    ["wrong kind", null, ""],
    ["missing", "25.00", "R$ 25,00"],
  ])(
    "leaves %s categories unselected on a copied draft",
    async (caseType, amount, textAmount) => {
      vi.setSystemTime(new Date("2026-12-10T14:00:00Z"));
      const user = userEvent.setup();
      const entry = {
        id: "original",
        kind: "EXPENSE",
        description: "Conta prevista",
        categoryId,
        categoryName: "Antiga",
        recurrenceId: null,
        expectedDate: "2026-12-02",
        expectedAmount: amount,
        actualDate: null,
        actualAmount: null,
      };
      const categories = [
        { id: "active-alt", name: "Atual", kind: "EXPENSE", active: true },
        ...(caseType === "missing"
          ? []
          : [
              {
                id: categoryId,
                name: "Antiga",
                kind: caseType === "wrong kind" ? "INCOME" : "EXPENSE",
                active: caseType !== "inactive",
              },
            ]),
      ];
      api.request.mockImplementation((url: string) => {
        if (url.startsWith("/api/finance-overview"))
          return Promise.resolve({ ...overview, categories, entries: [entry] });
        if (url.startsWith("/api/portfolio/monthly-review"))
          return Promise.resolve(noPortfolioHistory);
        return Promise.resolve({ recurrences: [], recurrenceOccurrences: [] });
      });
      renderFinance();
      await user.click(
        await screen.findByRole("button", {
          name: "Ações para Conta prevista",
        }),
      );
      await user.click(
        await screen.findByRole("menuitem", { name: "Copiar lançamento" }),
      );
      const form = within(
        await screen.findByRole("dialog", { name: "Copiar lançamento" }),
      );
      expect(form.getByLabelText("Valor (R$)")).toHaveProperty(
        "value",
        textAmount,
      );
      const date = form.getByRole("textbox", {
        name: amount === null ? "Quando?" : "Data prevista",
      });
      expect(date).toHaveProperty("value", "");
      const chooser = form.getByRole("combobox", { name: "Categoria" });
      expect(chooser.textContent).not.toContain("Antiga");
      await user.click(chooser);
      expect(await screen.findByRole("option", { name: "Atual" })).toBeTruthy();
      expect(screen.queryByRole("option", { name: "Antiga" })).toBeNull();
      expect(
        api.request.mock.calls.filter(
          ([url]) => url === "/api/financial-entries",
        ),
      ).toHaveLength(0);
    },
  );

  it("does not confirm a failed edit or silently navigate, then locates the saved edit", async () => {
    vi.setSystemTime(new Date("2026-01-01T14:00:00Z"));
    const user = userEvent.setup();
    const initial = {
      id: "edit-expense",
      kind: "EXPENSE",
      description: "Despesa de teste",
      categoryName: "Moradia",
      categoryId,
      expectedDate: "2026-01-01",
      expectedAmount: "39.90",
      actualDate: "2026-01-01",
      actualAmount: "39.90",
    };
    let reject = true;
    api.request.mockImplementation((url: string, options?: RequestInit) => {
      if (url === "/api/financial-entries" && options?.method === "PATCH") {
        if (reject) return Promise.reject(new Error("Falha de teste"));
        return Promise.resolve({ ...initial, actualDate: "2025-12-31" });
      }
      if (url.startsWith("/api/finance-overview")) {
        return Promise.resolve({ ...overview, entries: [initial] });
      }
      if (url.startsWith("/api/portfolio/monthly-review")) {
        return Promise.resolve(noPortfolioHistory);
      }
      return Promise.resolve({ recurrences: [], recurrenceOccurrences: [] });
    });
    renderFinance();
    await user.click(
      await screen.findByRole("button", {
        name: "Ações para Despesa de teste",
      }),
    );
    await user.click(await screen.findByRole("menuitem", { name: /Editar/ }));
    const date = screen.getByLabelText("Quando?");
    await user.clear(date);
    await user.type(date, "31/12/2025");
    const save = screen.getByRole("button", { name: "Salvar lançamento" });
    await user.click(save);
    await waitFor(() =>
      expect((save as HTMLButtonElement).disabled).toBe(false),
    );
    expect(
      screen.getByRole("dialog", { name: "Editar lançamento" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ver lançamento" })).toBeNull();
    reject = false;
    await user.click(save);
    expect(
      await screen.findByText("Lançamento salvo em dezembro de 2025."),
    ).toBeTruthy();
    expect(screen.getByText("janeiro de 2026")).toBeTruthy();
    await user.click(
      screen.getByRole("button", { name: "Dispensar confirmação" }),
    );
    expect(screen.queryByRole("button", { name: "Ver lançamento" })).toBeNull();
    expect(screen.getByText("janeiro de 2026")).toBeTruthy();
  }, 15_000);

  it("strips the standalone intent when closing the form with Escape", async () => {
    state.searchParams = "novo=lancamento";
    const user = userEvent.setup();
    renderFinance();
    await screen.findByRole("dialog", { name: "Novo lançamento" });
    await user.keyboard("{Escape}");
    expect(state.replace).toHaveBeenCalledWith("/financas", { scroll: false });
    expect(
      screen.queryByRole("dialog", { name: "Novo lançamento" }),
    ).toBeNull();
  });

  it("keeps direct entry intent closed for read-only support and does not fetch draft options", async () => {
    state.supportView = true;
    state.searchParams = "novo=lancamento";
    renderFinance();
    await screen.findByText("Lançamentos e vencimentos");
    expect(
      screen.queryByRole("dialog", { name: "Novo lançamento" }),
    ).toBeNull();
    expect(
      api.request.mock.calls.some(([url]) =>
        String(url).startsWith("/api/financial-recurrences"),
      ),
    ).toBe(false);
  });

  it("loads the portfolio review for the selected finance month", async () => {
    renderFinance();

    expect(
      await screen.findByText(/Ainda não há retratos mensais da carteira/),
    ).toBeTruthy();
    const financeRequest = api.request.mock.calls.find(([url]) =>
      String(url).startsWith("/api/finance-overview?month="),
    );
    const portfolioRequest = api.request.mock.calls.find(([url]) =>
      String(url).startsWith("/api/portfolio/monthly-review?period="),
    );
    const financeMonth = new URLSearchParams(
      String(financeRequest?.[0]).split("?")[1],
    ).get("month");

    expect(portfolioRequest?.[0]).toBe(
      `/api/portfolio/monthly-review?period=${financeMonth}`,
    );
  });

  it("keeps the finance screen available when the portfolio review fails", async () => {
    api.request.mockImplementation((url: string) => {
      if (url.startsWith("/api/finance-overview"))
        return Promise.resolve(overview);
      if (url.startsWith("/api/portfolio/monthly-review"))
        return Promise.reject(new Error("detalhe interno"));
      if (url.startsWith("/api/financial-recurrences"))
        return Promise.resolve({ recurrences: [], recurrenceOccurrences: [] });
      return Promise.resolve({});
    });

    renderFinance();

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Não foi possível carregar a revisão da carteira.",
    );
    expect(screen.queryByText("detalhe interno")).toBeNull();
    expect(screen.getByRole("heading", { name: "Fluxo do mês" })).toBeTruthy();
    expect(screen.getByText("Lançamentos e vencimentos")).toBeTruthy();
    expect(screen.getByText("Ainda não há registros neste mês.")).toBeTruthy();
  });

  it("shows only realized totals and a category breakdown without card reconciliation", async () => {
    api.request.mockImplementation((url: string) =>
      url.startsWith("/api/finance-overview")
        ? Promise.resolve({
            ...overview,
            summary: {
              ...overview.summary,
              completeness: "recorded_only",
              realizedIncome: "0.00",
              realizedExpenses: "0.00",
              recordedBalance: "0.00",
            },
          })
        : Promise.resolve({}),
    );
    renderFinance();

    for (const label of [
      "Entradas realizadas",
      "Saídas realizadas",
      "Resultado registrado",
      "Por categoria",
    ]) {
      expect((await screen.findAllByText(label)).length).toBeGreaterThan(0);
    }
    expect(screen.queryByText("Entradas previstas")).toBeNull();
    expect(screen.queryByText("Saídas previstas")).toBeNull();
    expect(screen.queryByText("Saldo previsto")).toBeNull();
    expect(screen.queryByText(/não é o saldo da conta bancária/)).toBeNull();
    expect(screen.queryByText("Compras no cartão")).toBeNull();
    expect(screen.queryByText("Conferir pagamentos de cartão")).toBeNull();
  });

  it("orders entries, category, history, and the collapsed simulator by priority", async () => {
    renderFinance();

    const category = await screen.findByText("Por categoria");
    const entries = screen.getByText("Lançamentos e vencimentos");
    const history = screen.getByRole("heading", {
      name: "Histórico realizado",
    });
    const simulator = screen.getByRole("button", {
      name: "Simular mudança no mês",
    });

    expect(
      entries.compareDocumentPosition(category) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      category.compareDocumentPosition(history) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      history.compareDocumentPosition(simulator) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(simulator.getAttribute("aria-expanded")).toBe("false");
  });

  it("keeps rendering when an older overview response has no category breakdown", async () => {
    const legacyOverview = JSON.parse(JSON.stringify(overview)) as Record<
      string,
      unknown
    >;
    delete legacyOverview.categoryBreakdown;
    api.request.mockResolvedValue(legacyOverview);

    renderFinance();

    expect(await screen.findByText("Por categoria")).toBeTruthy();
    expect(
      await screen.findByText(/Ainda não há saídas realizadas neste mês/),
    ).toBeTruthy();
  });

  it("opens the entry dialog from the empty month summary", async () => {
    const user = userEvent.setup();
    renderFinance();

    const summary = await screen.findByRole("region", {
      name: "Resumo do mês",
    });
    await user.click(
      await within(summary).findByRole("button", {
        name: "Registrar primeiro lançamento",
      }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Novo lançamento" }),
    ).toBeTruthy();
  });

  it("shows missing recorded values as unavailable instead of zero", async () => {
    renderFinance();

    expect(
      await screen.findByText(/Ainda não há registros neste mês/),
    ).toBeTruthy();
    expect(
      screen.queryByRole("heading", {
        name: "Distribuição pela estratégia",
      }),
    ).toBeNull();
    expect(screen.queryByText("Entradas realizadas")).toBeNull();
    expect(
      screen.getByRole<HTMLButtonElement>("button", {
        name: "Registrar primeiro lançamento",
      }).disabled,
    ).toBe(false);
    expect(
      screen.getByText(
        "Ainda não há dados realizados para comparar no histórico.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText("R$ 0,00")).toBeNull();
    expect(
      api.request.mock.calls.some(([url]) => url === "/api/portfolio/strategy"),
    ).toBe(false);
    expect(
      api.request.mock.calls.some(
        ([url]) => url === "/api/portfolio/strategy/contribution",
      ),
    ).toBe(false);
  });

  it("refreshes the overview after explicitly confirming a transfer", async () => {
    const user = userEvent.setup();
    let overviewReads = 0;
    const overviewWithSuggestion = {
      ...overview,
      transferCandidates: [
        {
          entryId: "11111111-1111-4111-8111-111111111111",
          relatedEntryId: "22222222-2222-4222-8222-222222222222",
          entryDescription: "Pix enviado",
          relatedDescription: "Pix recebido",
          entryAccount: "Inter",
          relatedAccount: "PagBank",
          actualAmount: "25.00",
          entryDate: "2026-11-10",
          relatedDate: "2026-11-11",
        },
      ],
      reversalReviews: [],
    };
    api.request.mockImplementation((url: string, options?: RequestInit) => {
      if (url.startsWith("/api/finance-overview")) {
        overviewReads += 1;
        return Promise.resolve(
          overviewReads === 1 ? overviewWithSuggestion : overview,
        );
      }
      if (url.startsWith("/api/financial-recurrences"))
        return Promise.resolve({ recurrences: [], recurrenceOccurrences: [] });
      if (
        url === "/api/financial-entry-relations" &&
        options?.method === "POST"
      )
        return Promise.resolve({ message: "Transferência confirmada." });
      return Promise.resolve({});
    });
    renderFinance();
    await user.click(
      await screen.findByRole("button", { name: /Revisar movimentações/ }),
    );
    await user.click(screen.getByRole("button", { name: "Confirmar" }));

    await waitFor(() => expect(overviewReads).toBeGreaterThanOrEqual(2));
    expect(api.request).toHaveBeenCalledWith(
      "/api/financial-entry-relations",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          kind: "TRANSFER",
          entryId: "11111111-1111-4111-8111-111111111111",
          relatedEntryId: "22222222-2222-4222-8222-222222222222",
        }),
      }),
    );
  });

  it("refreshes finance data after a recurrence is removed", async () => {
    const user = userEvent.setup();
    let overviewReads = 0;
    api.request.mockImplementation((url: string, options?: RequestInit) => {
      if (url.startsWith("/api/finance-overview")) {
        overviewReads += 1;
        return Promise.resolve(overview);
      }
      if (
        url === "/api/financial-recurrences?id=recurrence-delete" &&
        options?.method === "DELETE"
      ) {
        return Promise.resolve({ action: "ended" });
      }
      if (url.startsWith("/api/financial-recurrences")) {
        return Promise.resolve({
          recurrences: [
            {
              id: "recurrence-delete",
              kind: "EXPENSE",
              description: "Internet",
              categoryId,
              amount: "120.00",
              frequency: "MONTHLY",
              firstDueDate: "2026-10-11",
              essential: false,
              active: true,
            },
          ],
          recurrenceOccurrences: [],
        });
      }
      return Promise.resolve({});
    });
    renderFinance();
    await screen.findByText(/Ainda não há registros neste mês/);
    await user.click(screen.getByRole("button", { name: "Recorrências" }));
    await user.click(
      await screen.findByRole("button", { name: "Excluir Internet" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Excluir recorrência" }),
    );

    await waitFor(() => expect(overviewReads).toBeGreaterThanOrEqual(2));
    expect(api.request).toHaveBeenCalledWith(
      "/api/financial-recurrences?id=recurrence-delete",
      expect.objectContaining({ method: "DELETE" }),
      "Não foi possível remover a recorrência.",
    );
  });

  it("keeps a positive monthly forecast focused on finance without loading strategy data", async () => {
    const positiveForecast = {
      ...overview,
      summary: {
        ...overview.summary,
        expectedIncome: "8000.00",
        realizedIncome: "8000.00",
        expectedExpenses: "6000.00",
        realizedExpenses: "6000.00",
        expectedBalance: "2000.00",
        recordedBalance: "2000.00",
        completeness: "recorded_only" as const,
      },
    };
    api.request.mockImplementation((url: string) =>
      url.startsWith("/api/finance-overview")
        ? Promise.resolve(positiveForecast)
        : Promise.resolve({ recurrences: [], recurrenceOccurrences: [] }),
    );
    renderFinance();

    await waitFor(() =>
      expect(
        screen.getByText("Entradas realizadas").parentElement?.textContent,
      ).toContain("8.000,00"),
    );
    expect(
      screen.queryByRole("heading", {
        name: "Distribuição pela estratégia",
      }),
    ).toBeNull();
    expect(
      api.request.mock.calls.some(([url]) =>
        [
          "/api/portfolio/strategy",
          "/api/portfolio/strategy/contribution",
        ].includes(String(url)),
      ),
    ).toBe(false);
  });

  it("opens a central new-entry dialog in realized mode and offers optional planning", async () => {
    const user = userEvent.setup();
    renderFinance();
    await screen.findByText(/Ainda não há registros neste mês/);

    await user.click(screen.getByRole("button", { name: "Novo lançamento" }));

    expect(
      await screen.findByRole("dialog", { name: "Novo lançamento" }),
    ).toBeTruthy();
    expect(screen.getByText("Categoria")).toBeTruthy();
    expect(screen.queryByLabelText("Situação do lançamento")).toBeNull();
    expect(screen.queryByLabelText("Data prevista")).toBeNull();
    expect(screen.getByLabelText("Quando?")).toBeTruthy();
    await revealPlanning(user);
    await user.click(
      screen.getByRole("combobox", { name: "Situação do lançamento" }),
    );
    await user.click(
      screen.getByRole("option", {
        name: "Comparar o que planejei com o que paguei",
      }),
    );
    expect(screen.getByLabelText("Data prevista")).toBeTruthy();
    expect(screen.getByLabelText("Quando?")).toBeTruthy();
  });

  it("saves an entry and invalidates the monthly overview", async () => {
    const user = userEvent.setup();
    state.searchParams = "mes=2026-10";
    let overviewReads = 0;
    api.request.mockImplementation((url: string, options?: RequestInit) => {
      if (url.startsWith("/api/finance-overview")) {
        overviewReads += 1;
        return Promise.resolve(overview);
      }
      if (url.startsWith("/api/financial-recurrences"))
        return Promise.resolve({
          recurrences: [
            {
              id: "recurrence-1",
              kind: "EXPENSE",
              description: "Internet",
              categoryId,
              amount: "120.00",
              frequency: "MONTHLY",
              firstDueDate: "2026-10-11",
              essential: false,
              active: true,
            },
          ],
          recurrenceOccurrences: [],
        });
      if (url === "/api/financial-entries" && options?.method === "POST")
        return Promise.resolve({ id: "saved-entry", actualDate: "2026-10-10" });
      return Promise.resolve({});
    });
    renderFinance();
    await screen.findByText(/Ainda não há registros neste mês/);

    await user.click(screen.getByRole("button", { name: "Novo lançamento" }));
    await user.type(screen.getByLabelText("Descrição"), "Conta de luz");
    await user.click(screen.getByRole("combobox", { name: "Categoria" }));
    await user.click(await screen.findByRole("option", { name: "Moradia" }));
    const actualAmount = screen.getByLabelText("Valor (R$)", {
      selector: "#actual-amount",
    }) as HTMLInputElement;
    await user.type(actualAmount, "20000");
    expect(actualAmount.value).toBe("R$ 200,00");
    await user.clear(screen.getByLabelText("Quando?"));
    await user.type(screen.getByLabelText("Quando?"), "10/10/2026");
    await user.click(screen.getByRole("button", { name: "Salvar lançamento" }));

    expect(await screen.findByText("Lançamento salvo.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Ver lançamento" }));
    await waitFor(() =>
      expect(window.location.search).toContain("lancamento=saved-entry"),
    );
    await waitFor(() => expect(overviewReads).toBeGreaterThanOrEqual(2));
    expect(api.request).toHaveBeenCalledWith(
      "/api/financial-entries",
      expect.objectContaining({ method: "POST" }),
      "Não foi possível salvar o lançamento.",
    );
    const postCall = api.request.mock.calls.find(
      ([url, options]) =>
        url === "/api/financial-entries" && options?.method === "POST",
    );
    expect(JSON.parse(postCall?.[1]?.body as string)).toMatchObject({
      description: "Conta de luz",
      categoryId,
      actualAmount: 200,
      actualDate: "2026-10-10",
    });
  });

  it("shows the API error and retries the overview request", async () => {
    const user = userEvent.setup();
    let attempts = 0;
    api.request.mockImplementation((url: string) => {
      if (url.startsWith("/api/finance-overview")) {
        attempts += 1;
        return attempts === 1
          ? Promise.reject(new Error("Falha ao carregar o fluxo."))
          : Promise.resolve(overview);
      }
      return Promise.resolve({ recurrences: [], recurrenceOccurrences: [] });
    });
    renderFinance();

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Falha ao carregar o fluxo.",
    );
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));

    expect(
      await screen.findByText(/Ainda não há registros neste mês/),
    ).toBeTruthy();
    expect(attempts).toBe(2);
  });

  it("uses a client-safe fallback when the overview rejects without an Error", async () => {
    api.request.mockImplementation((url: string) =>
      url.startsWith("/api/finance-overview")
        ? Promise.reject("offline")
        : Promise.resolve({ recurrences: [], recurrenceOccurrences: [] }),
    );
    renderFinance();

    expect(
      await screen.findByText("Não foi possível carregar o fluxo financeiro."),
    ).toBeTruthy();
  });

  it("tolerates optional entry and history collections missing from a response", async () => {
    const incomplete = {
      ...overview,
      entries: undefined,
      history: {
        ...overview.history,
        months: undefined,
        explanation: undefined,
      },
    };
    api.request.mockImplementation((url: string) =>
      url.startsWith("/api/finance-overview")
        ? Promise.resolve(incomplete)
        : Promise.resolve({ recurrences: [], recurrenceOccurrences: [] }),
    );
    renderFinance();

    expect(
      await screen.findByText("Nenhum lançamento ou vencimento neste mês."),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Ainda não há dados realizados para comparar no histórico.",
      ),
    ).toBeTruthy();
  });

  it("loads the selected month and opens recurring management on demand", async () => {
    const user = userEvent.setup();
    renderFinance();
    await screen.findByText(/Ainda não há registros neste mês/);

    await user.click(screen.getByRole("button", { name: "Mês anterior" }));
    await waitFor(() =>
      expect(api.request).toHaveBeenCalledWith(
        expect.stringMatching(/^\/api\/finance-overview\?month=\d{4}-\d{2}$/),
        undefined,
        "Não foi possível carregar o fluxo financeiro.",
      ),
    );
    await user.click(screen.getByRole("button", { name: "Próximo mês" }));

    await user.click(screen.getByRole("button", { name: "Recorrências" }));
    expect(
      await screen.findByRole("dialog", { name: "Gerenciar recorrências" }),
    ).toBeTruthy();
    expect(api.request).toHaveBeenCalledWith(
      expect.stringMatching(
        /^\/api\/financial-recurrences\?month=\d{4}-\d{2}$/,
      ),
      undefined,
      "Não foi possível carregar as recorrências.",
    );
  });

  it("imports a reviewed statement and refreshes the monthly finance data", async () => {
    const user = userEvent.setup();
    let overviewReads = 0;
    api.request.mockImplementation((url: string) => {
      if (url.startsWith("/api/finance-overview")) {
        overviewReads += 1;
        return Promise.resolve(overview);
      }
      if (url.startsWith("/api/financial-recurrences"))
        return Promise.resolve({ recurrences: [], recurrenceOccurrences: [] });
      return Promise.resolve({ importedCount: 1 });
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            hash: "f".repeat(64),
            headers: ["Data", "Descrição", "Valor"],
            mapping: {
              dateColumn: 0,
              descriptionColumn: 1,
              amountColumn: 2,
              dateFormat: "DMY",
              decimalSeparator: "COMMA",
            },
            rows: [
              {
                sourceRow: 2,
                kind: "EXPENSE",
                description: "Mercado",
                actualDate: "2026-11-14",
                amount: 10,
                errors: [],
                categoryId,
                categorySource: "suggested",
                possibleDuplicate: false,
              },
            ],
          }),
          { status: 200 },
        ),
      ),
    );
    renderFinance();
    await screen.findByText(/Ainda não há registros neste mês/);

    await user.click(screen.getByRole("button", { name: "Importar extrato" }));
    fireEvent.change(
      screen.getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
      {
        target: {
          files: [new File(["statement"], "extrato.csv", { type: "text/csv" })],
        },
      },
    );
    await user.click(
      await screen.findByRole("button", { name: "Ver lançamentos" }),
    );
    await screen.findAllByLabelText("Descrição da linha 2");
    await user.click(
      screen.getByRole("button", { name: "Confirmar importação" }),
    );

    await waitFor(() => expect(overviewReads).toBeGreaterThanOrEqual(2));
    expect(api.request).toHaveBeenCalledWith(
      "/api/financial-statement-import/confirm",
      expect.objectContaining({ method: "POST" }),
      "Não foi possível confirmar o resultado da importação.",
    );
    expect(
      api.request.mock.calls.filter(
        ([url]) => url === "/api/financial-statement-import/confirm",
      ),
    ).toHaveLength(1);
    expect(await screen.findByText("Importação concluída")).toBeTruthy();
    expect(
      screen.queryByRole("dialog", { name: "Importar extrato" }),
    ).toBeNull();
  });

  it("opens the existing bank-only importer from the chosen closure month and cancels in place", async () => {
    const user = userEvent.setup();
    state.searchParams = "mes=2026-11";
    renderFinance();
    expect(
      screen.queryByRole("button", { name: "Importações do mês" }),
    ).toBeNull();
    expect(screen.getByText("Resumo do mês")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Importar extrato" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Importar extrato",
    });
    expect(
      within(dialog).getByLabelText("Selecionar extrato CSV, XLS ou XLSX"),
    ).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: "Importar extrato" }),
    ).toBeNull();
    expect(screen.getAllByText(/novembro de 2026/).length).toBeGreaterThan(0);
    expect(
      api.request.mock.calls.filter(([, init]) => init?.method === "POST"),
    ).toHaveLength(0);
  });

  it("loads a past month without requiring a manual close action", async () => {
    const user = userEvent.setup();
    let overviewReads = 0;
    api.request.mockImplementation((url: string) => {
      if (url.startsWith("/api/finance-overview")) {
        overviewReads += 1;
        return Promise.resolve(overview);
      }
      if (url.startsWith("/api/financial-recurrences"))
        return Promise.resolve({ recurrences: [], recurrenceOccurrences: [] });
      if (url.startsWith("/api/portfolio/monthly-review"))
        return Promise.resolve(noPortfolioHistory);
      return Promise.resolve({});
    });
    renderFinance();
    await screen.findByText(/Ainda não há registros neste mês/);
    await user.click(screen.getByRole("button", { name: "Mês anterior" }));
    await waitFor(() => expect(overviewReads).toBeGreaterThanOrEqual(2));
    expect(screen.getByText("novembro de 2026")).toBeTruthy();
    await waitFor(() =>
      expect(api.request).toHaveBeenCalledWith(
        "/api/portfolio/monthly-review?period=2026-11",
        undefined,
        "Não foi possível carregar os fechamentos da carteira.",
      ),
    );
    expect(screen.queryByRole("button", { name: "Fechar mês" })).toBeNull();
    expect(
      api.request.mock.calls.some(([url]) => url === "/api/finance-close"),
    ).toBe(false);
  });

  it("retries recurring data and creates a model from a launch", async () => {
    const user = userEvent.setup();
    state.searchParams = "gerenciar=recorrencias";
    let recurrenceAttempts = 0;
    let overviewReads = 0;
    api.request.mockImplementation((url: string, options?: RequestInit) => {
      if (url.startsWith("/api/finance-overview")) {
        overviewReads += 1;
        return Promise.resolve(overview);
      }
      if (url.startsWith("/api/financial-recurrences?")) {
        recurrenceAttempts += 1;
        return recurrenceAttempts === 1
          ? Promise.reject(new Error("Falha ao carregar recorrências."))
          : Promise.resolve({ recurrences: [], recurrenceOccurrences: [] });
      }
      return Promise.resolve({});
    });
    renderFinance();
    expect(
      (await screen.findAllByRole("alert")).some((alert) =>
        alert.textContent?.includes("Falha ao carregar recorrências."),
      ),
    ).toBe(true);
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(
      await screen.findByText(
        "Nenhuma recorrência cadastrada. Ative a opção de recorrência ao criar um lançamento.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Novo" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Close" }));

    await user.click(screen.getByRole("button", { name: "Novo lançamento" }));
    await user.type(screen.getByLabelText("Descrição"), "Aluguel");
    await user.click(screen.getByRole("combobox", { name: "Categoria" }));
    await user.click(await screen.findByRole("option", { name: "Moradia" }));
    await revealPlanning(user);
    await user.click(
      screen.getByRole("combobox", { name: "Situação do lançamento" }),
    );
    await user.click(
      screen.getByRole("option", { name: "Só planejar para depois" }),
    );
    await user.type(
      screen.getByLabelText("Valor (R$)", { selector: "#expected-amount" }),
      "500000",
    );
    await user.type(screen.getByLabelText("Data prevista"), "10/10/2026");
    await revealRecurrence(user);
    await user.click(
      screen.getByRole("checkbox", {
        name: "Criar recorrência para este lançamento",
      }),
    );
    await user.click(screen.getByRole("button", { name: "Salvar lançamento" }));

    await waitFor(() => expect(recurrenceAttempts).toBeGreaterThanOrEqual(2));
    await waitFor(() => expect(overviewReads).toBeGreaterThanOrEqual(2));
    expect(api.request).toHaveBeenCalledWith(
      "/api/financial-entries",
      expect.objectContaining({ method: "POST" }),
      "Não foi possível salvar o lançamento.",
    );
    const postCall = api.request.mock.calls.find(
      ([url, options]) =>
        url === "/api/financial-entries" && options?.method === "POST",
    );
    expect(JSON.parse(postCall?.[1]?.body as string)).toMatchObject({
      description: "Aluguel",
      categoryId,
      recurrence: {
        frequency: "MONTHLY",
        firstDueDate: "2026-11-10",
        essential: false,
      },
    });
  });

  it("opens recurring management from its route query and keeps support view read-only", async () => {
    state.supportView = true;
    state.searchParams = "gerenciar=recorrencias";
    api.request.mockImplementation((url: string) =>
      url.startsWith("/api/finance-overview")
        ? Promise.resolve(overview)
        : Promise.resolve({ recurrences: [], recurrenceOccurrences: [] }),
    );
    renderFinance();

    expect(
      await screen.findByRole("dialog", { name: "Gerenciar recorrências" }),
    ).toBeTruthy();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("button", { name: "Categorias" })).toBeNull();
    expect(
      screen
        .getByRole("button", { name: "Recorrências" })
        .hasAttribute("disabled"),
    ).toBe(true);
    expect(
      screen
        .getByRole("button", { name: "Novo lançamento" })
        .hasAttribute("disabled"),
    ).toBe(true);
    expect(screen.queryByRole("button", { name: "Novo" })).toBeNull();
  });

  it("opens and closes recurrence editing from the recurrence manager", async () => {
    const user = userEvent.setup();
    api.request.mockImplementation((url: string) =>
      url.startsWith("/api/finance-overview")
        ? Promise.resolve(overview)
        : Promise.resolve({
            recurrences: [
              {
                id: "recurrence-1",
                kind: "EXPENSE",
                description: "Aluguel",
                categoryId,
                amount: "550.00",
                frequency: "MONTHLY",
                firstDueDate: "2026-10-10",
                essential: true,
                active: true,
              },
            ],
            recurrenceOccurrences: [],
          }),
    );
    renderFinance();

    await user.click(
      await screen.findByRole("button", { name: "Recorrências" }),
    );
    await screen.findByRole("dialog", { name: "Gerenciar recorrências" });
    await user.click(screen.getByRole("button", { name: "Editar Aluguel" }));
    expect(
      await screen.findByRole("dialog", { name: "Editar recorrência" }),
    ).toBeTruthy();
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Editar recorrência" }),
      ).toBeNull(),
    );
  });

  it("shows realized totals and edits a saved entry", async () => {
    const user = userEvent.setup();
    const populated = {
      ...overview,
      summary: {
        expectedIncome: "5000.00",
        realizedIncome: "4800.00",
        expectedExpenses: "1800.00",
        realizedExpenses: "1700.00",
        expectedBalance: "3200.00",
        recordedBalance: "3100.00",
        undatedRecurringRealizations: 0,
        completeness: "recorded_only" as const,
      },
      entries: [
        {
          id: "entry-1",
          kind: "EXPENSE" as const,
          description: "Conta de luz",
          categoryId,
          categoryName: "Moradia",
          expectedAmount: "180.00",
          expectedDate: "2026-10-10",
          actualAmount: null,
          actualDate: null,
        },
      ],
      history: {
        ...overview.history,
        months: overview.history.months.map((item, index) =>
          index === 9
            ? {
                ...item,
                realizedIncome: "4800.00",
                realizedExpenses: "1700.00",
                recordedBalance: "3100.00",
              }
            : item,
        ),
      },
    };
    api.request.mockImplementation((url: string, options?: RequestInit) => {
      if (url.startsWith("/api/finance-overview"))
        return Promise.resolve(populated);
      if (url === "/api/financial-entries" && options?.method === "PATCH")
        return Promise.resolve({});
      if (url.startsWith("/api/financial-recurrences"))
        return Promise.resolve({
          recurrences: [
            {
              id: "recurrence-1",
              kind: "EXPENSE",
              description: "Internet",
              categoryId,
              amount: "120.00",
              frequency: "MONTHLY",
              firstDueDate: "2026-10-11",
              essential: false,
              active: true,
            },
          ],
          recurrenceOccurrences: [],
        });
      return Promise.resolve({ categories: overview.categories });
    });
    renderFinance();

    expect(await screen.findByText("Conta de luz")).toBeTruthy();
    expect(screen.getAllByText("Resultado registrado").length).toBeGreaterThan(
      0,
    );
    expect(
      screen.getByText("Entradas realizadas").parentElement?.parentElement
        ?.textContent,
    ).toContain("4.800,00");
    expect(
      screen.getByLabelText(
        "Gráfico de entradas e saídas realizadas nos últimos 12 meses",
      ),
    ).toBeTruthy();

    expect(screen.queryByRole("button", { name: "Categorias" })).toBeNull();

    await user.click(
      screen.getByRole("button", { name: "Ações para Conta de luz" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: /Editar/ }));
    expect(
      await screen.findByRole("dialog", { name: "Editar lançamento" }),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(
      screen.queryByRole("dialog", { name: "Editar lançamento" }),
    ).toBeNull();

    await user.click(screen.getByRole("button", { name: "Novo lançamento" }));
    expect(
      await screen.findByRole("dialog", { name: "Novo lançamento" }),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    await user.click(
      screen.getByRole("button", { name: "Ações para Conta de luz" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: /Editar/ }));
    expect(
      await screen.findByRole("dialog", { name: "Editar lançamento" }),
    ).toBeTruthy();
    const description = screen.getByLabelText("Descrição") as HTMLInputElement;
    await user.clear(description);
    await user.type(description, "Energia elétrica");
    await user.click(screen.getByRole("button", { name: "Salvar lançamento" }));
    await waitFor(() =>
      expect(api.request).toHaveBeenCalledWith(
        "/api/financial-entries",
        expect.objectContaining({ method: "PATCH" }),
        "Não foi possível salvar o lançamento.",
      ),
    );
  }, 10_000);

  it("marks a negative period result and refreshes after deleting an entry", async () => {
    const user = userEvent.setup();
    const populated = {
      ...overview,
      summary: {
        ...overview.summary,
        expectedBalance: "-200.00",
        recordedBalance: "-100.00",
      },
      entries: [
        {
          id: "entry-delete",
          kind: "EXPENSE" as const,
          description: "Conta de teste",
          categoryId,
          categoryName: "Moradia",
          expectedAmount: "100.00",
          expectedDate: "2026-10-10",
          actualAmount: null,
          actualDate: null,
        },
      ],
    };
    api.request.mockImplementation((url: string, options?: RequestInit) => {
      if (url.startsWith("/api/finance-overview"))
        return Promise.resolve(populated);
      if (
        url === "/api/financial-entries?id=entry-delete" &&
        options?.method === "DELETE"
      )
        return Promise.resolve({});
      if (url.startsWith("/api/financial-recurrences"))
        return Promise.resolve({ recurrences: [], recurrenceOccurrences: [] });
      return Promise.resolve({ categories: overview.categories });
    });
    renderFinance();

    await screen.findByText("Conta de teste");
    expect(
      screen.getAllByText("Resultado registrado")[0].parentElement
        ?.parentElement?.className,
    ).toContain("text-status-danger");

    await user.click(
      screen.getByRole("button", { name: "Ações para Conta de teste" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: /Excluir/ }));
    await user.click(screen.getByRole("button", { name: "Confirmar remoção" }));

    await waitFor(() =>
      expect(
        api.request.mock.calls.filter(([url]) =>
          String(url).startsWith("/api/finance-overview"),
        ).length,
      ).toBeGreaterThan(1),
    );
  });
});

describe("local paid essential expense review through Finanças", () => {
  const contribution = (id: string, description: string) => ({
    entryId: id,
    description,
    categoryId,
    date: "2026-10-14",
    amount: "80.00",
    originalAmount: "100.00",
  });
  const paid = contribution("rent", "Moradia paga");
  const forecast = contribution("forecast", "Previsão sem pagamento");
  const statement = contribution("card-bill", "Pagamento agregado de fatura");
  function scenario({
    pending = false,
    duplicate = false,
    month = "2026-10",
  } = {}) {
    state.owner = "owner-test";
    state.achievementPrototype = true;
    state.searchParams = `mes=${month}`;
    vi.setSystemTime(new Date("2026-12-06T14:00:00Z"));
    const ledger = (item: typeof paid) => ({
      id: item.entryId,
      kind: "EXPENSE",
      description: item.description,
      categoryId,
      categoryName: "Moradia",
      expectedDate: null,
      expectedAmount: null,
      actualDate: item.date,
      actualAmount: item.originalAmount,
    });
    api.request.mockImplementation((url: string, init?: RequestInit) =>
      Promise.resolve(
        url.startsWith("/api/finance-overview")
          ? {
              ...overview,
              month,
              entries: [
                ledger(paid),
                {
                  ...ledger(forecast),
                  actualDate: null,
                  actualAmount: null,
                  expectedDate: forecast.date,
                  expectedAmount: forecast.originalAmount,
                },
                { ...ledger(statement), cardSettlementStatus: "AGGREGATE" },
              ],
              categoryContributions: {
                income: [],
                expenses: [
                  paid,
                  forecast,
                  statement,
                  ...(duplicate ? [paid] : []),
                ],
              },
              reversalReviews: pending
                ? [{ entryId: "pending", expenses: [] }]
                : [],
            }
          : url.startsWith("/api/finance-review/source-scope")
            ? {
                month,
                revision: "a".repeat(64),
                declaration:
                  init?.method === "POST"
                    ? { state: "saved", outsideSources: "reported" }
                    : { state: "absent" },
                sources: [
                  {
                    kind: "ACCOUNT",
                    label: "Conta fictícia A",
                    status: "review-recorded",
                  },
                  {
                    kind: "ACCOUNT",
                    label: "Conta fictícia B",
                    status: "statement-missing",
                  },
                  {
                    kind: "CARD",
                    label: "Cartão fictício",
                    status: "card-proof-unavailable",
                  },
                ],
              }
            : url.startsWith("/api/portfolio/monthly-review")
              ? noPortfolioHistory
              : {},
      ),
    );
    return renderFinance();
  }

  it("classifies a net actual payment, never a budget or bill aggregate, and does not claim scope or write", async () => {
    scenario();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Importar extrato" }));
    await user.click(
      await screen.findByRole("button", { name: "Conferir extratos" }),
    );
    await user.click(
      await screen.findByRole("button", {
        name: "Revisar despesas essenciais pagas",
      }),
    );
    const review = within(
      screen.getByRole("region", { name: "Despesas essenciais pagas" }),
    );
    const row = review.getByRole("combobox", { name: /Moradia paga/ });
    expect(review.getAllByRole("combobox")).toHaveLength(1);
    expect(review.getByText(/Cobertura não comprovada/)).toBeTruthy();
    await user.selectOptions(row, "essential");
    expect(
      review.getByText(
        /1 de 1 revisadas · Subtotal de essenciais sinalizadas: R\$\s80,00/,
      ),
    ).toBeTruthy();
    await user.selectOptions(row, "not-essential");
    expect(
      review.getByText(
        /1 de 1 revisadas · Subtotal de essenciais sinalizadas: R\$\s0,00/,
      ),
    ).toBeTruthy();
    await user.selectOptions(row, "");
    expect(review.getByText("0 de 1 revisadas")).toBeTruthy();
    expect(
      api.request.mock.calls.some(([, init]) => Boolean(init?.method)),
    ).toBe(false);
  });

  it("keeps all known sources and records the declaration only on explicit save", async () => {
    scenario();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Importar extrato" }));
    await user.click(
      await screen.findByRole("button", { name: "Conferir extratos" }),
    );
    const button = await screen.findByRole("button", {
      name: "Ver contas e cartões do mês",
    });
    expect(
      api.request.mock.calls.some(([url]) => url.includes("source-scope")),
    ).toBe(false);
    await user.click(button);
    const scope = within(
      screen.getByRole("region", { name: "Fontes do fechamento" }),
    );
    expect(
      await scope.findByText("Conferências registradas: 1 de 3"),
    ).toBeTruthy();
    expect(scope.getByText("Falta extrato completo deste mês")).toBeTruthy();
    expect(scope.getByText("Sem conferência de cartão")).toBeTruthy();
    await user.selectOptions(
      scope.getByRole("combobox", { name: "Outras fontes neste mês" }),
      "reported",
    );
    expect(scope.getByText(/Escopo incompleto/)).toBeTruthy();
    expect(scope.getAllByRole("listitem")).toHaveLength(3);
    expect(
      api.request.mock.calls.some(([, init]) => Boolean(init?.method)),
    ).toBe(false);
    await user.click(
      scope.getByRole("button", { name: "Salvar declaração do mês" }),
    );
    await scope.findByText("Declaração registrada.");
    expect(scope.getAllByRole("listitem")).toHaveLength(3);
    expect(api.request).toHaveBeenCalledWith(
      "/api/finance-review/source-scope",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          month: "2026-10",
          revision: "a".repeat(64),
          outsideSources: "reported",
        }),
        headers: { "x-finance-expected-owner": "owner-test" },
      }),
    );
  });

  it("withholds the subtotal while reconciliation is pending", async () => {
    scenario({ pending: true });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Importar extrato" }));
    await user.click(
      await screen.findByRole("button", { name: "Conferir extratos" }),
    );
    await user.click(
      await screen.findByRole("button", {
        name: "Revisar despesas essenciais pagas",
      }),
    );
    const review = within(
      screen.getByRole("region", { name: "Despesas essenciais pagas" }),
    );
    await user.selectOptions(
      review.getByRole("combobox", { name: /Moradia paga/ }),
      "essential",
    );
    expect(review.getByText(/Resolva as pendências/)).toBeTruthy();
    expect(review.queryByText(/Subtotal/)).toBeNull();
  });

  it("fails closed on duplicate expense observations", async () => {
    scenario({ duplicate: true });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Importar extrato" }));
    await user.click(
      await screen.findByRole("button", { name: "Conferir extratos" }),
    );
    await user.click(
      await screen.findByRole("button", {
        name: "Revisar despesas essenciais pagas",
      }),
    );
    const review = within(
      screen.getByRole("region", { name: "Despesas essenciais pagas" }),
    );
    expect(review.getByText(/lançamentos duplicados/)).toBeTruthy();
    expect(review.queryByRole("combobox")).toBeNull();
  });

  it("keeps the prototype out of the open month", async () => {
    scenario({ month: "2026-12" });
    await waitFor(() =>
      expect(api.request).toHaveBeenCalledWith(
        expect.stringMatching(/finance-overview/),
        expect.anything(),
        expect.anything(),
      ),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Importar extrato" }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Conferir extratos" }),
    );
    expect(
      screen.queryByRole("button", {
        name: "Revisar despesas essenciais pagas",
      }),
    ).toBeNull();
  });
});

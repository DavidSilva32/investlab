// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  routerReplace: vi.fn(),
  supportView: false as boolean | null | "error",
  financeCompleteness: undefined as undefined | "no_data",
  history: undefined as
    | undefined
    | { months: { expectedRecordCount: number; actualRecordCount: number }[] },
}));

vi.mock("@/components/portfolio-import", () => ({
  PortfolioImport: () => <p>Importação lateral aberta</p>,
}));

vi.mock("@/components/app-page-skeleton", () => ({
  AppContentSkeleton: () => <p>Carregando dashboard...</p>,
}));

vi.mock("@/app/(private)/_components/dashboard-finances-card", () => ({
  useDashboardFinanceOverview: () => ({
    isSuccess: mocks.financeCompleteness === "no_data",
    data: {
      summary: { completeness: mocks.financeCompleteness },
      history: mocks.history,
    },
  }),
  DashboardFinancesCard: ({
    offerFirstEntry,
  }: {
    offerFirstEntry?: boolean;
  }) => (
    <>
      <p>Resumo financeiro do dashboard</p>
      {offerFirstEntry && <p>Atalho financeiro antecipado habilitado</p>}
    </>
  ),
}));

vi.mock("@/app/(private)/_components/dashboard-bills-card", () => ({
  DashboardBillsCard: () => (
    <a href="/financas#contas-a-pagar">Ver contas a pagar</a>
  ),
}));

vi.mock("@/app/(private)/_components/dashboard-summary", () => ({
  DashboardSummary: ({
    objectives,
    destinationsUnavailable,
    destinationsLoading,
    reserveObservation,
    financeCompleteness,
    objectivesNavigation,
    onOpenReserve,
    onOpenImport,
    onRetryDestinations,
    onObjectivesOpenChange,
    onObjectivesNavigationChange,
    supportReadOnly,
    supportChecking,
    supportCheckError,
    onImportOpenChange,
    manualPositions,
  }: {
    objectives?: Array<{
      id?: string;
      name?: string;
      currentValue?: number | null;
      balanceTracking?: { observedOn: string } | null;
    }>;
    financeCompleteness?: "no_data";
    destinationsUnavailable?: boolean;
    destinationsLoading?: boolean;
    reserveObservation?: {
      observedAmountCents: string;
      observedOn: string;
    } | null;
    objectivesNavigation?: { objectiveId: string | null };
    onOpenReserve?: () => void;
    onOpenImport?: () => void;
    onRetryDestinations?: () => void;
    onObjectivesOpenChange?: (open: boolean) => void;
    onObjectivesNavigationChange?: (
      objectiveId: string | null,
      screen?: string | null,
    ) => void;
    supportReadOnly?: boolean;
    supportChecking?: boolean;
    supportCheckError?: boolean;
    onImportOpenChange?: (open: boolean) => void;
    manualPositions?: unknown[];
  }) => (
    <>
      <p>Resumo do dashboard</p>
      <p>Estado do mês: {financeCompleteness ?? "não confirmado"}</p>
      {supportReadOnly && <p>Dashboard em modo somente leitura</p>}
      {supportChecking && <p>Contexto de suporte pendente</p>}
      {!supportReadOnly && !supportChecking && !supportCheckError && (
        <button type="button">Adicionar posição</button>
      )}
      <p>Objetivos configurados: {objectives?.length ?? 0}</p>
      {objectives?.map((objective) => (
        <p key={objective.id ?? objective.name}>
          {objective.name}: {objective.currentValue ?? "Saldo não informado"}
          {objective.balanceTracking?.observedOn ?? ""}
        </p>
      ))}
      <p>Posições visíveis: {manualPositions?.length ?? 0}</p>
      <button type="button" onClick={onOpenReserve}>
        Ver reserva
      </button>
      {reserveObservation && (
        <p>
          Saldo observado: {reserveObservation.observedAmountCents} em{" "}
          {reserveObservation.observedOn}
        </p>
      )}
      <button type="button" onClick={onOpenImport}>
        Importar pela reserva
      </button>
      <button type="button" onClick={() => onObjectivesOpenChange?.(false)}>
        Fechar objetivos
      </button>
      <button
        type="button"
        onClick={() => onObjectivesNavigationChange?.("objective-trip")}
      >
        Abrir planejamento da viagem
      </button>
      {objectivesNavigation?.objectiveId && (
        <p>Objetivo aberto no painel: {objectivesNavigation.objectiveId}</p>
      )}
      <button type="button" onClick={() => onImportOpenChange?.(true)}>
        Abrir importação
      </button>
      {destinationsLoading && <p>Carregando destinos</p>}
      {destinationsUnavailable && (
        <>
          <p>Destinos indisponíveis</p>
          <button type="button" onClick={onRetryDestinations}>
            Tentar novamente
          </button>
        </>
      )}
    </>
  ),
}));

import { DashboardClient } from "@/app/(private)/_components/dashboard-client";
import { QueryProvider } from "@/components/query-provider";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.routerReplace }),
}));
vi.mock("@/components/app-shell", () => ({
  useAdminSupportView: () => mocks.supportView,
}));

function renderDashboard(openImportOnLoad = false) {
  return render(
    <QueryProvider>
      <DashboardClient openImportOnLoad={openImportOnLoad} />
    </QueryProvider>,
  );
}

function jsonResponse(body: unknown, ok = true) {
  return Promise.resolve({ ok, json: async () => body });
}

const overview = {
  positions: [],
  referenceRates: { selic: null, cdi: null, ipca: null },
};

const objectivesOverview = { objectives: [] };
const learningProgress = {
  courses: [
    { courseId: "fixed_income", passed: true },
    { courseId: "brazilian_equities", passed: true },
    { courseId: "international_etfs", passed: true },
    { courseId: "fiis", passed: true },
  ],
};

function dashboardResponse(
  url: string,
  portfolio: unknown = overview,
  objectives: unknown = objectivesOverview,
) {
  if (url === "/api/portfolio") return jsonResponse(portfolio);
  if (url === "/api/portfolio/objectives") return jsonResponse(objectives);
  if (url === "/api/learning/progress") return jsonResponse(learningProgress);
  throw new Error(`Unexpected dashboard request: ${url}`);
}

describe("DashboardClient", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    mocks.routerReplace.mockReset();
    mocks.supportView = false;
    mocks.financeCompleteness = undefined;
    mocks.history = undefined;
    window.history.replaceState(null, "", "/");
  });

  it("loads portfolio data and objective balances independently", async () => {
    const fetchMock = vi.fn((url: string) => dashboardResponse(url));
    vi.stubGlobal("fetch", fetchMock);

    renderDashboard();

    expect(await screen.findByText("Resumo do dashboard")).toBeTruthy();
    expect(await screen.findByText("Objetivos configurados: 0")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith("/api/portfolio");
    expect(fetchMock).toHaveBeenCalledWith("/api/portfolio/objectives");
    expect(fetchMock).not.toHaveBeenCalledWith("/api/learning/progress");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("offers the single first-entry fallback while the portfolio is pending", async () => {
    mocks.financeCompleteness = "no_data";
    mocks.history = {
      months: [{ expectedRecordCount: 0, actualRecordCount: 0 }],
    };
    let resolvePortfolio!: (response: {
      ok: boolean;
      json: () => Promise<unknown>;
    }) => void;
    const pendingPortfolio = new Promise<{
      ok: boolean;
      json: () => Promise<unknown>;
    }>((resolve) => {
      resolvePortfolio = resolve;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        url === "/api/portfolio" ? pendingPortfolio : dashboardResponse(url),
      ),
    );
    renderDashboard();

    expect(
      screen.getByText("Atalho financeiro antecipado habilitado"),
    ).toBeTruthy();
    expect(
      screen.queryByRole("link", { name: "Organizar meu mês" }),
    ).toBeNull();
    expect(
      screen.getByRole("status", { name: "Carregando carteira" }),
    ).toBeTruthy();
    const billsLink = screen.getByRole("link", { name: "Ver contas a pagar" });
    expect(billsLink.getAttribute("href")).toBe("/financas#contas-a-pagar");
    await act(async () => {
      resolvePortfolio(await jsonResponse(overview));
    });
    expect(screen.getByRole("link", { name: "Ver contas a pagar" })).toBe(
      billsLink,
    );

    expect(
      await screen.findByRole("link", { name: "Organizar meu mês" }),
    ).toBeTruthy();
    expect(
      screen.queryByText("Atalho financeiro antecipado habilitado"),
    ).toBeNull();
  });

  it("does not lose the first-entry fallback if the portfolio fails", async () => {
    mocks.financeCompleteness = "no_data";
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        url === "/api/portfolio"
          ? jsonResponse({ message: "Carteira indisponível." }, false)
          : dashboardResponse(url),
      ),
    );
    renderDashboard();

    expect(await screen.findByText("Carteira indisponível.")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Ver contas a pagar" }),
    ).toBeTruthy();
    expect(
      screen.getByText("Atalho financeiro antecipado habilitado"),
    ).toBeTruthy();
  });

  it("passes the confirmed empty financial month to dashboard priorities", async () => {
    mocks.financeCompleteness = "no_data";
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => dashboardResponse(url)),
    );
    renderDashboard();
    expect(await screen.findByText("Estado do mês: no_data")).toBeTruthy();
  });

  it("offers two direct paths for an empty account, including its automatic reserve", async () => {
    mocks.financeCompleteness = "no_data";
    mocks.history = {
      months: [{ expectedRecordCount: 0, actualRecordCount: 0 }],
    };
    const fetchMock = vi.fn((url: string, _options?: RequestInit) =>
      dashboardResponse(url, overview, {
        objectives: [
          {
            id: "reserve",
            kind: "RESERVE",
            currentValue: null,
            targetAmount: null,
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderDashboard();
    expect(
      (
        await screen.findByRole("link", { name: "Organizar meu mês" })
      ).getAttribute("href"),
    ).toBe("/financas?novo=lancamento");
    expect(
      screen
        .getByRole("link", { name: "Acompanhar meus investimentos" })
        .getAttribute("href"),
    ).toBe("/carteira");
    const skip = screen.getByRole("button", { name: "Pular por agora" });
    fireEvent.click(skip);
    expect(
      screen.queryByRole("link", { name: "Organizar meu mês" }),
    ).toBeNull();
    const show = screen.getByRole("button", {
      name: "Ver opções para começar",
    });
    expect(document.activeElement).toBe(show);
    expect(screen.getByText("Resumo financeiro do dashboard")).toBeTruthy();
    fireEvent.click(show);
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Pular por agora" }),
    );
    expect(
      fetchMock.mock.calls.every(([, options]) => options === undefined),
    ).toBe(true);
  });

  it.each([
    [{ expectedRecordCount: 0, actualRecordCount: 1 }, []],
    [{ expectedRecordCount: 1, actualRecordCount: 0 }, []],
    [
      { expectedRecordCount: 0, actualRecordCount: 0 },
      [{ id: "trip", kind: "CUSTOM", currentValue: null, targetAmount: 400 }],
    ],
    [
      { expectedRecordCount: 0, actualRecordCount: 0 },
      [{ id: "reserve", kind: "RESERVE", currentValue: 0, targetAmount: null }],
    ],
    [
      { expectedRecordCount: 0, actualRecordCount: 0 },
      [
        {
          id: "reserve",
          kind: "RESERVE",
          currentValue: null,
          targetAmount: 800,
        },
      ],
    ],
  ])(
    "keeps the regular dashboard when there is prior financial activity or a configured goal",
    async (month, objectives) => {
      mocks.financeCompleteness = "no_data";
      mocks.history = { months: [month] };
      vi.stubGlobal(
        "fetch",
        vi.fn((url: string) =>
          dashboardResponse(url, overview, { objectives }),
        ),
      );
      renderDashboard();
      await screen.findByText(`Objetivos configurados: ${objectives.length}`);
      expect(
        screen.queryByRole("link", { name: "Organizar meu mês" }),
      ).toBeNull();
    },
  );

  it("passes the reserve observation to the summary and opens its B3 importer", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        dashboardResponse(url, overview, {
          objectives: [
            {
              id: "trip",
              name: "Viagem",
              currentValue: 123,
              kind: "PERSONAL_GOAL",
              balanceTracking: {
                observedAmountCents: "12300",
                observedOn: "2026-11-13",
              },
            },
            {
              id: "reserve",
              name: "Reserva",
              currentValue: 56042.48,
              kind: "RESERVE",
              balanceTracking: {
                observedAmountCents: "5604248",
                observedOn: "2026-11-14",
              },
            },
          ],
        }),
      ),
    );

    renderDashboard();

    expect(
      await screen.findByText("Saldo observado: 5604248 em 2026-11-14"),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Importar pela reserva" }),
    );
    expect(await screen.findByText("Importação lateral aberta")).toBeTruthy();
  });

  it("passes support mode to the empty dashboard so onboarding stays read only", async () => {
    mocks.supportView = true;
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => dashboardResponse(url)),
    );

    renderDashboard();

    expect(
      await screen.findByText("Dashboard em modo somente leitura"),
    ).toBeTruthy();
  });

  it("fails closed while support status is unresolved and only opens deep-linked import for the account owner", async () => {
    mocks.supportView = null;
    const overviewWithPosition = {
      ...overview,
      positions: [
        {
          id: "position-1",
          product: "CDB",
          assetCode: null,
          institution: null,
          indexer: null,
          issuedAt: null,
          maturityAt: null,
          quantity: "1",
          totalValue: "100",
        },
      ],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => dashboardResponse(url, overviewWithPosition)),
    );

    const dashboard = renderDashboard(true);
    expect(await screen.findByText("Resumo do dashboard")).toBeTruthy();
    expect(screen.getByText("Contexto de suporte pendente")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain(
      "Verificando o modo de visualização",
    );
    expect(screen.getByText("Posições visíveis: 1")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Adicionar posição" }),
    ).toBeNull();
    expect(screen.queryByText("Importação lateral aberta")).toBeNull();

    mocks.supportView = true;
    dashboard.rerender(
      <QueryProvider>
        <DashboardClient openImportOnLoad />
      </QueryProvider>,
    );
    expect(await screen.findByText("Resumo do dashboard")).toBeTruthy();
    expect(screen.getByText("Dashboard em modo somente leitura")).toBeTruthy();
    expect(screen.queryByText("Importação lateral aberta")).toBeNull();

    mocks.supportView = false;
    dashboard.rerender(
      <QueryProvider>
        <DashboardClient openImportOnLoad />
      </QueryProvider>,
    );
    expect(await screen.findByText("Resumo do dashboard")).toBeTruthy();
    expect(screen.queryByText("Dashboard em modo somente leitura")).toBeNull();
    expect(await screen.findByText("Importação lateral aberta")).toBeTruthy();
  });

  it("keeps dashboard data visible and actions gated after support status fails", async () => {
    mocks.supportView = "error";
    const overviewWithPosition = {
      ...overview,
      positions: [
        {
          id: "position-1",
          product: "CDB",
          assetCode: null,
          institution: null,
          indexer: null,
          issuedAt: null,
          maturityAt: null,
          quantity: "1",
          totalValue: "100",
        },
      ],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => dashboardResponse(url, overviewWithPosition)),
    );
    renderDashboard(true);

    expect(await screen.findByText("Resumo do dashboard")).toBeTruthy();
    expect(screen.getByText("Posições visíveis: 1")).toBeTruthy();
    expect(
      screen.queryByText("Falha recuperável no contexto de suporte"),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Adicionar posição" }),
    ).toBeNull();
    expect(screen.queryByText("Importação lateral aberta")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Tentar novamente o contexto" }),
    ).toBeNull();
  });

  it("does not infer objective balances from legacy position assignment metadata", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        url === "/api/portfolio/objectives"
          ? jsonResponse({
              ...objectivesOverview,
              objectives: [
                {
                  id: "long-term",
                  name: "Longo prazo",
                  currentValue: null,
                  purpose: "LONG_TERM_INVESTMENT",
                  missingPositionCount: 2,
                },
              ],
            })
          : dashboardResponse(url),
      ),
    );

    renderDashboard();

    expect(await screen.findByText("Objetivos configurados: 1")).toBeTruthy();
    expect(
      await screen.findByText(/Longo prazo: Saldo não informado/u),
    ).toBeTruthy();
  });

  it("opens the reserve in the dashboard panel without changing routes", async () => {
    const fetchMock = vi.fn((url: string) => dashboardResponse(url));
    vi.stubGlobal("fetch", fetchMock);

    renderDashboard();
    await screen.findByText("Resumo do dashboard");
    screen.getByRole("button", { name: "Ver reserva" }).click();

    expect(
      await screen.findByText("Objetivo aberto no painel: reserve"),
    ).toBeTruthy();
    expect(mocks.routerReplace).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe("/");
  });

  it("keeps dashboard panel navigation synchronized when a child changes views", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => dashboardResponse(url)),
    );

    renderDashboard();
    await screen.findByText("Resumo do dashboard");
    screen
      .getByRole("button", { name: "Abrir planejamento da viagem" })
      .click();
    expect(
      await screen.findByText("Objetivo aberto no painel: objective-trip"),
    ).toBeTruthy();

    screen.getByRole("button", { name: "Fechar objetivos" }).click();
    await waitFor(() =>
      expect(
        screen.queryByText("Objetivo aberto no painel: objective-trip"),
      ).toBeNull(),
    );
  });

  it("opens the same B3 sheet without the overview and consumes the deep link only on close", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        url === "/api/portfolio"
          ? Promise.resolve(
              Response.json(
                { message: "Carteira indisponível" },
                { status: 503 },
              ),
            )
          : dashboardResponse(url),
      ),
    );
    renderDashboard(true);
    expect(await screen.findByText("Importação lateral aberta")).toBeTruthy();
    expect(mocks.routerReplace).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(mocks.routerReplace).toHaveBeenCalledWith("/dashboard", {
      scroll: false,
    });
    expect(
      await screen.findByRole("button", { name: "Importar arquivo da B3" }),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Importar arquivo da B3" }),
    );
    expect(await screen.findByText("Importação lateral aberta")).toBeTruthy();
  });

  it("keeps a dismissed deep-linked import closed after rerender", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => dashboardResponse(url)),
    );
    const dashboard = renderDashboard(true);

    expect(await screen.findByText("Importação lateral aberta")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByText("Importação lateral aberta")).toBeNull();

    dashboard.rerender(
      <QueryProvider>
        <DashboardClient openImportOnLoad />
      </QueryProvider>,
    );
    expect(screen.queryByText("Importação lateral aberta")).toBeNull();
  });

  it("opens and closes the import sheet from dashboard quick actions", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => dashboardResponse(url)),
    );
    renderDashboard();
    await screen.findByText("Resumo do dashboard");

    fireEvent.click(screen.getByRole("button", { name: "Abrir importação" }));
    expect(screen.getByText("Importação lateral aberta")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByText("Importação lateral aberta")).toBeNull();
  });

  it("keeps the portfolio available and retries only unavailable objectives", async () => {
    let objectiveRequests = 0;
    const fetchMock = vi.fn((url: string) => {
      if (url === "/api/portfolio/objectives" && objectiveRequests++ === 0) {
        return jsonResponse({}, false);
      }
      return dashboardResponse(url);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderDashboard();

    expect(await screen.findByText("Resumo do dashboard")).toBeTruthy();
    expect(await screen.findByText("Destinos indisponíveis")).toBeTruthy();
    screen.getByRole("button", { name: "Tentar novamente" }).click();

    expect(await screen.findByText("Objetivos configurados: 0")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(
      fetchMock.mock.calls.filter(
        ([url]) => url === "/api/portfolio/objectives",
      ),
    ).toHaveLength(2);
  });

  it("announces an overview API failure and allows retry", async () => {
    let portfolioRequests = 0;
    const fetchMock = vi.fn((url: string) => {
      if (url === "/api/portfolio" && portfolioRequests++ === 0) {
        return jsonResponse(
          { message: "Dashboard indisponível pela API." },
          false,
        );
      }
      return dashboardResponse(url);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderDashboard();

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Dashboard indisponível pela API.",
    );
    screen.getByRole("button", { name: "Tentar novamente" }).click();
    expect(await screen.findByText("Resumo do dashboard")).toBeTruthy();
  });

  it("uses the fixed fallback when an API payload has no safe message", async () => {
    let portfolioRequests = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (url === "/api/portfolio" && portfolioRequests++ === 0) {
          return jsonResponse({}, false);
        }
        return dashboardResponse(url);
      }),
    );

    renderDashboard();

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Não foi possível carregar o dashboard.",
    );
  });

  it("keeps cached portfolio data visible after a later refresh fails", async () => {
    const fetchMock = vi.fn((url: string) => dashboardResponse(url));
    vi.stubGlobal("fetch", fetchMock);

    renderDashboard();
    await screen.findByText("Resumo do dashboard");

    let failPortfolioRefresh = true;
    fetchMock.mockImplementation((url: string) => {
      if (url === "/api/portfolio" && failPortfolioRefresh) {
        failPortfolioRefresh = false;
        return Promise.reject(new Error("private transport detail"));
      }
      return dashboardResponse(url);
    });
    window.dispatchEvent(new Event("portfolio:updated"));

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Não foi possível carregar o dashboard.",
    );
    expect(screen.queryByText("private transport detail")).toBeNull();
    expect(screen.getByText("Resumo do dashboard")).toBeTruthy();
    screen.getByRole("button", { name: "Tentar novamente" }).click();
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("redirects unauthorized sessions without looping on the login page", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => dashboardResponse(url)),
    );
    renderDashboard();
    await screen.findByText("Resumo do dashboard");

    window.dispatchEvent(new Event("auth:unauthorized"));
    expect(mocks.routerReplace).toHaveBeenCalledWith("/entrar");

    mocks.routerReplace.mockClear();
    window.history.replaceState(null, "", "/entrar");
    window.dispatchEvent(new Event("auth:unauthorized"));
    expect(mocks.routerReplace).not.toHaveBeenCalled();
  });
});

// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));

const identity = vi.hoisted(() => ({
  owner: undefined as string | undefined,
  support: false as boolean | null | "error",
  achievements: false,
}));
vi.mock("@/components/app-shell", async (load) => ({
  ...(await load<typeof import("@/components/app-shell")>()),
  useShellAuthenticatedUserId: () => identity.owner,
  useAdminSupportView: () => identity.support,
}));
vi.mock("@/components/achievements/achievement-host", async (load) => ({
  ...(await load<
    typeof import("@/components/achievements/achievement-host")
  >()),
  useAchievementExperience: () => (identity.achievements ? {} : null),
}));

vi.mock("sonner", () => ({
  toast: { error: toastError },
}));
vi.mock("@/components/reference-rates", () => ({
  ReferenceRates: () => <p>Taxas de referência</p>,
}));
vi.mock(
  "@/app/(private)/portfolio/_components/emergency-reserve-editor",
  () => ({
    EmergencyReserveEditor: () => <div>Editor da reserva</div>,
  }),
);
vi.mock("@/app/(private)/portfolio/_components/portfolio-objectives", () => ({
  PortfolioObjectives: ({
    navigation,
    onNavigationChange,
  }: {
    navigation: {
      open: boolean;
      objectiveId: string | null;
      screen: string | null;
    };
    onNavigationChange: (
      objectiveId: string | null,
      screen?: string | null,
    ) => void;
  }) => (
    <div>
      Resumo e detalhes dos objetivos
      <output data-testid="objective-route">
        {`${navigation.open}:${navigation.objectiveId}:${navigation.screen}`}
      </output>
      <button
        type="button"
        onClick={() => onNavigationChange("reserve", "reserve-settings")}
      >
        Configurar reserva vinculada
      </button>
    </div>
  ),
}));
vi.mock("@/app/(private)/portfolio/_components/portfolio-allocation", () => ({
  PortfolioAllocation: ({
    reviewMissingClass,
  }: {
    reviewMissingClass?: boolean;
  }) =>
    reviewMissingClass ? (
      <input
        type="checkbox"
        aria-label="Só posições sem classe"
        aria-checked="true"
        readOnly
        checked
      />
    ) : null,
}));
vi.mock("@/components/ui/chart", () => ({
  ChartTooltipContent: () => null,
  ChartContainer: ({
    children,
    config: _config,
    ...props
  }: React.PropsWithChildren<Record<string, unknown>>) => (
    <div {...props}>{children}</div>
  ),
}));
vi.mock("recharts", () => ({
  Area: () => null,
  AreaChart: () => <div data-testid="area-chart" />,
  CartesianGrid: () => null,
  Tooltip: () => null,
  Bar: () => null,
  BarChart: () => <div data-testid="bar-chart" />,
  Cell: () => null,
  XAxis: () => null,
  YAxis: () => null,
}));
vi.mock("@/app/(private)/portfolio/_components/portfolio-details", () => ({
  PositionDetails: ({
    analysisTickersByPositionId,
    positions,
  }: {
    positions: { id: string }[];
    analysisTickersByPositionId?: ReadonlyMap<string, string>;
  }) => (
    <div>
      <p>Posições</p>
      <span data-testid="position-ids">
        {positions.map(({ id }) => id).join(",")}
      </span>
      {[...(analysisTickersByPositionId ?? new Map())].map(([id, ticker]) => (
        <a key={id} href={`/analises?ticker=${ticker}`}>
          Analisar ação {ticker}
        </a>
      ))}
    </div>
  ),
  MovementDetails: () => <p>Movimentações</p>,
}));

import { PortfolioClient } from "@/app/(private)/portfolio/_components/portfolio-client";
import { getPortfolioInsights } from "@/lib/portfolio-insights";
import { getPortfolioConcentration } from "@/lib/portfolio-concentration";
import { QueryProvider } from "@/components/query-provider";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));

function renderPortfolio(
  activeView: "overview" | "positions" | "movements",
  initial?: {
    initialObjectivesOpen?: boolean;
    initialClassificationOpen?: boolean;
    initialObjectiveId?: string | null;
    initialObjectiveScreen?: string | null;
    selectedPositionId?: string | null;
  },
) {
  return render(
    <QueryProvider>
      <PortfolioClient activeView={activeView} {...initial} />
    </QueryProvider>,
  );
}

const overview = {
  positions: [],
  insights: getPortfolioInsights([]),
  movements: [],
  referenceRates: { selic: null, cdi: null, ipca: null },
  nextContributionGuidance: {
    status: "target_gap" as const,
    title: "Considere Renda fixa para o próximo aporte",
    explanation: "Sua carteira está abaixo da meta pessoal registrada.",
  },
};
const monthlyReview = {
  availablePeriods: [],
  history: [],
  selectedPeriod: null,
  untrackedManualPositionCount: 0,
  status: "no_history" as const,
  dateAlignment: "unavailable" as const,
  compositionCoverage: "unknown" as const,
  current: null,
  previous: null,
  observedChangeCents: null,
  gapMonths: 0,
  flowSeparation: {
    status: "unavailable" as const,
    explanation: "Não é possível separar aportes de rendimento.",
  },
};
const successfulPortfolioFetch = () =>
  vi.fn((url: string) =>
    Promise.resolve({
      ok: true,
      json: async () =>
        url.startsWith("/api/portfolio/monthly-review")
          ? monthlyReview
          : url === "/api/portfolio/allocation"
            ? { classDistribution: getPortfolioConcentration([], "assetClass") }
            : overview,
    }),
  );

describe("PortfolioClient", () => {
  beforeEach(() => {
    HTMLElement.prototype.hasPointerCapture = () => false;
    HTMLElement.prototype.setPointerCapture = () => undefined;
    HTMLElement.prototype.releasePointerCapture = () => undefined;
    HTMLElement.prototype.scrollIntoView = () => undefined;
  });

  afterEach(() => {
    cleanup();
    identity.owner = undefined;
    identity.support = false;
    identity.achievements = false;
    window.history.replaceState(null, "", "/carteira");
    toastError.mockReset();
    vi.restoreAllMocks();
  });

  it("offers one primary action in the overview and opens the real position modal by keyboard", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", successfulPortfolioFetch());
    renderPortfolio("overview");
    const add = await screen.findByRole("button", {
      name: "Adicionar posição",
    });
    expect(
      screen.getAllByRole("button", { name: "Adicionar posição" }),
    ).toHaveLength(1);
    expect(add.className).toContain("w-full sm:w-auto");
    add.focus();
    await user.keyboard("{Enter}");
    expect(
      await screen.findByRole("dialog", { name: "Adicionar posição manual" }),
    ).toBeTruthy();
    expect(screen.getByText("Registre o saldo, não uma compra.")).toBeTruthy();
    expect(screen.getByLabelText("Nome do investimento")).toBeTruthy();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(add));
  });

  it.each([true, null, "error"] as const)(
    "does not expose manual creation before ownership is confirmed (%s)",
    async (support) => {
      identity.support = support;
      vi.stubGlobal("fetch", successfulPortfolioFetch());
      renderPortfolio("overview");
      expect(
        await screen.findByText("Valor conhecido da carteira"),
      ).toBeTruthy();
      expect(
        screen.queryByRole("button", { name: "Adicionar posição" }),
      ).toBeNull();
      window.dispatchEvent(new Event("portfolio:manual-position:create"));
      expect(
        screen.queryByRole("dialog", { name: "Adicionar posição manual" }),
      ).toBeNull();
    },
  );

  it.each([
    ["overview", "Valor conhecido da carteira"],
    ["positions", "Posições"],
    ["movements", "Movimentações"],
  ] as const)("loads the %s view through the API", async (activeView, text) => {
    vi.stubGlobal("fetch", successfulPortfolioFetch());

    renderPortfolio(activeView);

    await waitFor(() =>
      expect(screen.queryByText("Carregando carteira")).toBeNull(),
    );
    expect(await screen.findByText(text)).toBeTruthy();
    expect(fetch).toHaveBeenCalledWith("/api/portfolio");
    if (activeView === "overview") {
      expect(fetch).toHaveBeenCalledWith("/api/portfolio/allocation");
      expect(fetch).toHaveBeenCalledWith("/api/portfolio/monthly-review");
    } else if (activeView === "positions") {
      expect(fetch).not.toHaveBeenCalledWith("/api/portfolio/allocation");
    }
  });

  it.each(["first", "missing"])(
    "handles a linked position without matching titles (%s)",
    async (selectedPositionId) => {
      const shared = {
        product: "Mesmo nome",
        institution: "Banco",
        totalValue: "100",
      };
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({
          ok: true,
          json: async () => ({
            ...overview,
            positions: [
              { ...shared, id: "first" },
              { ...shared, id: "second" },
            ],
          }),
        }),
      );
      renderPortfolio("positions", { selectedPositionId });
      const selected = selectedPositionId === "first";
      expect((await screen.findByTestId("position-ids")).textContent).toBe(
        selected ? "first" : "first,second",
      );
      expect(screen.getByRole("status").textContent).toBe(
        selected
          ? "Mostrando a posição selecionada"
          : "Essa posição não está mais disponível.",
      );
      if (selected)
        expect(
          screen
            .getByRole("link", { name: "Ver todas as posições" })
            .getAttribute("href"),
        ).toBe("/carteira?view=positions");
    },
  );
  it("uses the overview classification to link eligible positions without requesting allocation again", async () => {
    const classifiedPosition = {
      id: "bbse-position",
      product: "BB Seguridade Participações S.A.",
      assetCode: "BBSE3",
      totalValue: "1000",
      institution: "Corretora",
      maturityAt: null,
      classification: {
        assetClass: "Renda variável",
        subClass: "Ação preferencial",
        geography: "Brasil",
      },
    };
    const fetchMock = vi.fn((url: string) =>
      Promise.resolve({
        ok: true,
        json: async () =>
          url === "/api/portfolio"
            ? {
                ...overview,
                positions: [classifiedPosition],
              }
            : monthlyReview,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    renderPortfolio("positions");

    const analyzeLink = await screen.findByRole("link", {
      name: "Analisar ação BBSE3",
    });
    expect(analyzeLink.getAttribute("href")).toBe("/analises?ticker=BBSE3");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/portfolio");
    expect(fetchMock).not.toHaveBeenCalledWith("/api/portfolio/allocation");
  });

  it("does not offer individual analysis for positions without a classification", async () => {
    const fetchMock = vi.fn((url: string) =>
      Promise.resolve({
        ok: true,
        json: async () =>
          url === "/api/portfolio"
            ? {
                ...overview,
                positions: [
                  {
                    id: "unclassified-position",
                    product: "Ativo não classificado",
                    assetCode: "BBSE3",
                    totalValue: "1000",
                    institution: "Corretora",
                    maturityAt: null,
                    classification: null,
                  },
                ],
              }
            : monthlyReview,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    renderPortfolio("positions");

    expect(await screen.findByText("Posições")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Analisar ação/ })).toBeNull();
  });

  it("retries a monthly close request and refetches for the selected year", async () => {
    let monthlyReviewRequest = 0;
    const fetchMock = vi.fn((url: string) => {
      if (url.startsWith("/api/portfolio/monthly-review")) {
        monthlyReviewRequest += 1;
        return monthlyReviewRequest === 1
          ? Promise.resolve({
              ok: false,
              json: async () => ({ message: "Fechamentos indisponíveis." }),
            })
          : Promise.resolve({
              ok: true,
              json: async () => ({
                ...monthlyReview,
                availablePeriods: ["2026-08", "2025-12", "2025-07"],
                selectedPeriod: "2026-08",
              }),
            });
      }
      return url === "/api/portfolio/allocation"
        ? Promise.resolve({
            ok: true,
            json: async () => ({
              classDistribution: getPortfolioConcentration([], "assetClass"),
            }),
          })
        : Promise.resolve({ ok: true, json: async () => overview });
    });
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();

    renderPortfolio("overview");
    expect(await screen.findByText("Fechamentos indisponíveis.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    await screen.findByRole("combobox", { name: "Ano de referência" });
    await user.click(
      screen.getByRole("combobox", { name: "Ano de referência" }),
    );
    await user.click(screen.getByRole("option", { name: "2025" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/portfolio/monthly-review?period=2025-12",
      ),
    );
  });

  it("keeps reference rates by the summary and opens one objectives sheet", async () => {
    vi.stubGlobal("fetch", successfulPortfolioFetch());

    renderPortfolio("overview");
    const pushState = vi.spyOn(window.history, "pushState");
    const replaceState = vi.spyOn(window.history, "replaceState");

    expect(await screen.findByText("Taxas de referência")).toBeTruthy();
    const objectivesShortcut = screen.getByRole("button", {
      name: "Objetivos e destinos",
    });
    expect(objectivesShortcut).toBeTruthy();
    expect(objectivesShortcut.className).toContain("rounded-xl");
    expect(objectivesShortcut.className).toContain("justify-between");
    expect(objectivesShortcut.querySelector("svg")).toBeTruthy();
    const detailsShortcut = screen.getByRole("button", {
      name: "Classificar posições",
    });
    expect(detailsShortcut.className).toContain("rounded-xl");
    expect(detailsShortcut.querySelector("svg")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Configurar reserva" }),
    ).toBeNull();
    const user = userEvent.setup();
    await user.click(
      screen.getByRole("button", { name: "Objetivos e destinos" }),
    );
    expect(new URLSearchParams(window.location.search).get("panel")).toBe(
      "objectives",
    );
    expect(
      await screen.findByText("Resumo e detalhes dos objetivos"),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", {
        name: "Objetivos e destinos",
      }),
    ).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(pushState).toHaveBeenCalledTimes(1);
    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(new URLSearchParams(window.location.search).has("panel")).toBe(
      false,
    );
    await user.click(
      screen.getByRole("button", {
        name: "Classificar posições",
      }),
    );
    expect(
      screen.queryByText("Considere Renda fixa para o próximo aporte"),
    ).toBeNull();
    expect(
      screen.getByRole("heading", {
        name: "Classificar posições",
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("region", {
        name: "Classificação das posições",
      }),
    ).toBeTruthy();
  });

  it("opens classification deep links and synchronizes browser history without mutating positions", async () => {
    vi.stubGlobal("fetch", successfulPortfolioFetch());
    window.history.replaceState(null, "", "/carteira?panel=classification");
    renderPortfolio("overview", { initialClassificationOpen: true });
    expect(
      await screen.findByRole("heading", {
        name: "Classificar posições",
      }),
    ).toBeTruthy();
    const user = userEvent.setup();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(new URLSearchParams(window.location.search).has("panel")).toBe(
      false,
    );
    window.history.pushState(null, "", "/carteira?panel=classification");
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(
      await screen.findByRole("heading", {
        name: "Classificar posições",
      }),
    ).toBeTruthy();
    expect(vi.mocked(fetch).mock.calls.every((call) => call.length === 1)).toBe(
      true,
    );
  });

  it("opens the existing classification sheet directly from a diagnostic action", async () => {
    const positions = [
      {
        id: "one",
        product: "Ativo",
        totalValue: "100",
        institution: "Banco",
        maturityAt: null,
        classification: { assetClass: null, subClass: null, geography: null },
      },
    ];
    const base = successfulPortfolioFetch();
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        url === "/api/portfolio/allocation"
          ? Promise.resolve({
              ok: true,
              json: async () => ({
                classDistribution: getPortfolioConcentration(
                  positions,
                  "assetClass",
                ),
                positions,
              }),
            })
          : url === "/api/portfolio"
            ? Promise.resolve({
                ok: true,
                json: async () => ({
                  ...overview,
                  positions,
                  insights: getPortfolioInsights(positions),
                }),
              })
            : base(url),
      ),
    );
    renderPortfolio("overview");
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", { name: "Revisar classes" }),
    );
    expect(
      await screen.findByRole("heading", {
        name: "Classificar posições",
      }),
    ).toBeTruthy();
    expect(new URLSearchParams(window.location.search).get("panel")).toBe(
      "classification",
    );
    expect(
      (
        await screen.findByRole("checkbox", { name: "Só posições sem classe" })
      ).getAttribute("aria-checked"),
    ).toBe("true");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Revisar classes" }),
    );
  });

  it("contains objective management in the viewport-sized Sheet", async () => {
    vi.stubGlobal("fetch", successfulPortfolioFetch());

    renderPortfolio("overview");

    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", { name: "Objetivos e destinos" }),
    );
    expect(
      await screen.findByRole("heading", { name: "Objetivos e destinos" }),
    ).toBeTruthy();
    const sheet = screen.getByRole("dialog");
    expect(sheet.className).toContain("inset-y-0");
    expect(sheet.className).toContain("h-dvh");
    expect(sheet.className).toContain("max-h-dvh");
    expect(sheet.className).toContain("flex-col");
    expect(sheet.className).toContain("overflow-hidden");
    expect(sheet.className).not.toContain("overflow-y-auto");
    expect(sheet.className).toContain("w-full");
    expect(sheet.className).toContain("sm:max-w-3xl");
    expect(sheet.className).not.toMatch(/inset-y-auto|top-4|h-auto/);
    const scrollRegion = screen.getByRole("region", {
      name: "Conteúdo dos objetivos e destinos",
    });
    expect(scrollRegion.className).toContain("min-h-0");
    expect(scrollRegion.className).toContain("flex-1");
    expect(scrollRegion.className).toContain("overflow-y-auto");
    expect(scrollRegion.className).toContain("overscroll-contain");
    expect(scrollRegion.textContent).toContain(
      "Resumo e detalhes dos objetivos",
    );
  });

  it("pushes objective detail changes into the URL", async () => {
    vi.stubGlobal("fetch", successfulPortfolioFetch());
    const user = userEvent.setup();
    renderPortfolio("overview");

    await user.click(
      await screen.findByRole("button", { name: "Objetivos e destinos" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Configurar reserva vinculada" }),
    );

    expect(new URLSearchParams(window.location.search).get("objective")).toBe(
      "reserve",
    );
    expect(new URLSearchParams(window.location.search).get("screen")).toBe(
      "reserve-settings",
    );
    expect(screen.getByTestId("objective-route").textContent).toBe(
      "true:reserve:reserve-settings",
    );
  });

  it("opens deep-linked reserve and objective screens and follows browser navigation", async () => {
    vi.stubGlobal("fetch", successfulPortfolioFetch());
    window.history.replaceState(
      null,
      "",
      "/carteira?panel=objectives&objective=reserve&screen=reserve-settings",
    );

    renderPortfolio("overview", {
      initialObjectivesOpen: true,
      initialObjectiveId: "reserve",
      initialObjectiveScreen: "reserve-settings",
    });

    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.getByTestId("objective-route").textContent).toBe(
      "true:reserve:reserve-settings",
    );

    window.history.pushState(
      null,
      "",
      "/carteira?view=positions&panel=objectives&objective=6ba7b810-9dad-41d1-80b4-00c04fd430c8",
    );
    window.dispatchEvent(new PopStateEvent("popstate"));
    await waitFor(() =>
      expect(screen.getByTestId("objective-route").textContent).toBe(
        "true:6ba7b810-9dad-41d1-80b4-00c04fd430c8:null",
      ),
    );

    window.history.pushState(null, "", "/carteira?view=positions");
    window.dispatchEvent(new PopStateEvent("popstate"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    window.history.pushState(
      null,
      "",
      "/carteira?view=positions&panel=objectives&objective=6ba7b810-9dad-41d1-80b4-00c04fd430c8",
    );
    window.dispatchEvent(new PopStateEvent("popstate"));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(new URLSearchParams(window.location.search).get("view")).toBe(
      "positions",
    );
    expect(new URLSearchParams(window.location.search).has("objective")).toBe(
      false,
    );
  });

  it("reloads the portfolio after a CDI rate is updated", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => overview,
    });
    vi.stubGlobal("fetch", fetchMock);

    renderPortfolio("positions");
    await screen.findByText("Posições");

    window.dispatchEvent(new Event("portfolio:updated"));

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it("announces an initial API failure and allows a retry", async () => {
    let overviewRequest = 0;
    const fetchMock = vi.fn((url: string) => {
      if (url.startsWith("/api/portfolio/monthly-review")) {
        return Promise.resolve({ ok: true, json: async () => monthlyReview });
      }
      if (url === "/api/portfolio/allocation") {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            classDistribution: getPortfolioConcentration([], "assetClass"),
          }),
        });
      }
      overviewRequest += 1;
      return overviewRequest === 1
        ? Promise.resolve({
            ok: false,
            json: async () => ({ message: "Carteira indisponível pela API." }),
          })
        : Promise.resolve({ ok: true, json: async () => overview });
    });
    vi.stubGlobal("fetch", fetchMock);

    renderPortfolio("overview");

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Carteira indisponível pela API.",
    );
    expect(toastError).not.toHaveBeenCalled();

    await screen
      .findByRole("button", { name: "Tentar novamente" })
      .then((button) => button.click());

    expect(await screen.findByText("Valor conhecido da carteira")).toBeTruthy();
  });

  it("uses a fixed fallback for a network failure on the initial load", async () => {
    let overviewRequest = 0;
    const fetchMock = vi.fn((url: string) => {
      if (url.startsWith("/api/portfolio/monthly-review")) {
        return Promise.resolve({ ok: true, json: async () => monthlyReview });
      }
      if (url === "/api/portfolio/allocation") {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            classDistribution: getPortfolioConcentration([], "assetClass"),
          }),
        });
      }
      overviewRequest += 1;
      return overviewRequest === 1
        ? Promise.reject(new Error("private transport detail"))
        : Promise.resolve({ ok: true, json: async () => overview });
    });
    vi.stubGlobal("fetch", fetchMock);

    renderPortfolio("overview");

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Não foi possível carregar a carteira.",
    );
    expect(screen.queryByText("private transport detail")).toBeNull();
    expect(toastError).not.toHaveBeenCalled();

    await screen
      .findByRole("button", { name: "Tentar novamente" })
      .then((button) => button.click());
    expect(await screen.findByText("Valor conhecido da carteira")).toBeTruthy();
  });

  it("keeps the loaded portfolio visible when a refresh fails", async () => {
    let overviewRequest = 0;
    const fetchMock = vi.fn((url: string) => {
      if (url.startsWith("/api/portfolio/monthly-review"))
        return Promise.resolve({ ok: true, json: async () => monthlyReview });
      if (url === "/api/portfolio/allocation")
        return Promise.resolve({
          ok: true,
          json: async () => ({
            classDistribution: getPortfolioConcentration([], "assetClass"),
          }),
        });
      overviewRequest += 1;
      return overviewRequest === 1
        ? Promise.resolve({ ok: true, json: async () => overview })
        : Promise.reject(new Error("network"));
    });
    vi.stubGlobal("fetch", fetchMock);

    renderPortfolio("overview");
    await screen.findByText("Valor conhecido da carteira");

    window.dispatchEvent(new Event("portfolio:updated"));

    await vi.waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    expect(toastError).toHaveBeenCalledWith(
      "Não foi possível carregar a carteira.",
    );
    expect(screen.getByText("Valor conhecido da carteira")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("uses the API message in a refresh toast without duplicating inline feedback", async () => {
    let overviewRequest = 0;
    const fetchMock = vi.fn((url: string) => {
      if (url.startsWith("/api/portfolio/monthly-review"))
        return Promise.resolve({ ok: true, json: async () => monthlyReview });
      if (url === "/api/portfolio/allocation")
        return Promise.resolve({
          ok: true,
          json: async () => ({
            classDistribution: getPortfolioConcentration([], "assetClass"),
          }),
        });
      overviewRequest += 1;
      return overviewRequest === 1
        ? Promise.resolve({ ok: true, json: async () => overview })
        : Promise.resolve({
            ok: false,
            json: async () => ({ message: "Atualização recusada pela API." }),
          });
    });
    vi.stubGlobal("fetch", fetchMock);

    renderPortfolio("overview");
    await screen.findByText("Valor conhecido da carteira");
    window.dispatchEvent(new Event("portfolio:updated"));

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("Atualização recusada pela API."),
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("retries only the class distribution while preserving other wallet data", async () => {
    const user = userEvent.setup();
    let allocations = 0;
    const fetchMock = vi.fn((url: string) =>
      Promise.resolve(
        url.startsWith("/api/portfolio/monthly-review")
          ? { ok: true, json: async () => monthlyReview }
          : url === "/api/portfolio/allocation"
            ? allocations++ === 0
              ? { ok: false, json: async () => ({}) }
              : {
                  ok: true,
                  json: async () => ({
                    classDistribution: getPortfolioConcentration(
                      [],
                      "assetClass",
                    ),
                  }),
                }
            : { ok: true, json: async () => overview },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    renderPortfolio("overview");

    expect(
      await screen.findByText("Não foi possível carregar esta distribuição."),
    ).toBeTruthy();
    const institutions = screen.getByText("Onde está · por instituição");
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(
      await screen.findByText("Não há valores classificados disponíveis."),
    ).toBeTruthy();
    expect(screen.getByText("Onde está · por instituição")).toBe(institutions);
    expect(screen.getByText("Valor conhecido da carteira")).toBeTruthy();
    expect(
      fetchMock.mock.calls.filter(([url]) => url === "/api/portfolio"),
    ).toHaveLength(1);
    expect(allocations).toBe(2);
  });

  it("shows an empty distribution when allocation succeeds without positions", async () => {
    const fetchMock = vi.fn((url: string) =>
      Promise.resolve(
        url.startsWith("/api/portfolio/monthly-review")
          ? { ok: true, json: async () => monthlyReview }
          : url === "/api/portfolio/allocation"
            ? {
                ok: true,
                json: async () => ({
                  classDistribution: getPortfolioConcentration(
                    [],
                    "assetClass",
                  ),
                }),
              }
            : { ok: true, json: async () => overview },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    renderPortfolio("overview");

    expect(
      await screen.findByText("Não há valores classificados disponíveis."),
    ).toBeTruthy();
  });
});

describe("the source evidence panel in a private portfolio review", () => {
  const period = "2026-11";
  const summary = {
    referenceDate: "2026-11-30",
    importedAt: "2026-12-01T12:00:00.000Z",
    sources: ["B3"],
    sourceReferences: [],
    positionCount: 1,
    valuedPositionCount: 1,
    unvaluedPositionCount: 0,
    knownValueCents: "10000",
    valuationMethods: ["FECHAMENTO"],
    manualPositionDates: [],
    manualConversionDates: [],
    valuationReferenceDates: ["2026-11-30"],
  };
  const closedReview = {
    ...monthlyReview,
    selectedPeriod: period,
    availablePeriods: [period],
    history: [{ period, summary, completeness: "complete" }],
    current: summary,
    status: "ready",
  };
  function installReview(review: unknown) {
    const request = vi.fn(async (url: string) =>
      Response.json(
        url.startsWith("/api/portfolio/monthly-review")
          ? review
          : url === "/api/portfolio/allocation"
            ? { classDistribution: getPortfolioConcentration([], "assetClass") }
            : overview,
      ),
    );
    vi.stubGlobal("fetch", request);
    return request;
  }

  afterEach(() => {
    cleanup();
    identity.owner = undefined;
    identity.support = false;
    identity.achievements = false;
    vi.unstubAllGlobals();
  });

  it("uses the authenticated owner and opens the evidence for the selected close", async () => {
    identity.owner = "private-owner";
    identity.achievements = true;
    const request = installReview({
      ...closedReview,
      evidence: {
        b3: { referenceDate: summary.referenceDate, positions: [] },
        manual: [],
      },
    });
    renderPortfolio("overview");
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", {
        name: "Ver fontes e cobertura do fechamento",
      }),
    );
    expect(
      await screen.findByRole("region", { name: "Posições da B3" }),
    ).toBeTruthy();
    expect(request).toHaveBeenCalledWith(
      "/api/portfolio",
      expect.objectContaining({
        headers: { "x-portfolio-expected-owner": "private-owner" },
      }),
    );
    expect(request).toHaveBeenCalledWith(
      "/api/portfolio/monthly-review?period=2026-11&evidence=1",
      expect.objectContaining({
        headers: { "x-portfolio-expected-owner": "private-owner" },
      }),
    );
  });

  it.each([
    {
      owner: undefined,
      support: false,
      achievements: true,
      review: closedReview,
    },
    {
      owner: "private-owner",
      support: true,
      achievements: true,
      review: closedReview,
    },
    {
      owner: "private-owner",
      support: false,
      achievements: false,
      review: closedReview,
    },
    {
      owner: "private-owner",
      support: false,
      achievements: true,
      review: { ...monthlyReview },
    },
    {
      owner: "private-owner",
      support: false,
      achievements: true,
      review: { ...monthlyReview, selectedPeriod: period },
    },
  ])(
    "does not render or query evidence without the feature and a private selected close %#",
    async ({ owner, support, achievements, review }) => {
      identity.owner = owner;
      identity.support = support;
      identity.achievements = achievements;
      const request = installReview(review);
      renderPortfolio("overview");
      expect(await screen.findByText("Evolução patrimonial")).toBeTruthy();
      expect(
        screen.queryByRole("button", {
          name: "Ver fontes e cobertura do fechamento",
        }),
      ).toBeNull();
      expect(
        request.mock.calls
          .map(([url]) => url)
          .some((url) => url.includes("evidence=1")),
      ).toBe(false);
    },
  );
});

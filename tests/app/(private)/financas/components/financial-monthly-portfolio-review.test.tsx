// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MonthlyPortfolioReview } from "@/backend/services/monthly-portfolio-review";
import { ApiError } from "@/lib/api-client";

const api = vi.hoisted(() => ({ request: vi.fn() }));

vi.mock("@/lib/api-client", () => ({
  ApiError: class ApiError extends Error {
    constructor(message: string) {
      super(message);
      this.name = "ApiError";
    }
  },
  apiRequest: (url: string, ...args: unknown[]) => api.request(url, ...args),
}));

import { FinancialMonthlyPortfolioReview } from "@/app/(private)/financas/_components/financial-monthly-portfolio-review";

const month = "2026-08";
const current = {
  referenceDate: "2026-08-31",
  importedAt: "2026-09-01T10:00:00.000Z",
  sources: ["B3", "Valor informado"],
  sourceReferences: [
    { source: "B3", referenceDate: "2026-08-31" },
    { source: "Valor informado", referenceDate: "2026-08-30" },
  ],
  positionCount: 3,
  valuedPositionCount: 3,
  unvaluedPositionCount: 0,
  knownValueCents: "125050",
  valuationMethods: ["FECHAMENTO"],
  manualPositionDates: [],
  manualConversionDates: [],
  valuationReferenceDates: ["2026-08-31"],
};
const previous = {
  ...current,
  referenceDate: "2026-07-31",
  knownValueCents: "120050",
};

function review(
  status: MonthlyPortfolioReview["status"] = "ready",
  overrides: Partial<MonthlyPortfolioReview> = {},
): MonthlyPortfolioReview {
  return {
    availablePeriods: ["2026-08", "2026-07"],
    history: [],
    selectedPeriod: month,
    untrackedManualPositionCount: 0,
    status,
    dateAlignment: "aligned",
    compositionCoverage: "equivalent",
    valuationMethodCoverage: "equivalent",
    current,
    previous,
    observedChangeCents: "5000",
    gapMonths: 0,
    flowSeparation: {
      status: "unavailable",
      explanation:
        "As movimentações importadas não comprovam a cobertura dos aportes.",
    },
    ...overrides,
  };
}

function renderReview() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={client}>
      <FinancialMonthlyPortfolioReview month={month} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  api.request.mockReset();
  api.request.mockResolvedValue(review());
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("FinancialMonthlyPortfolioReview", () => {
  it("uses the selected month and explains the known value and observed difference", async () => {
    const user = userEvent.setup();
    renderReview();

    const value = await screen.findByText(/1\.250,50/);
    const difference = screen.getByRole("img", {
      name: /Diferença patrimonial observada: R\$\s50,00/,
    });
    expect(value.closest("dl")).toBe(difference.closest("dl"));
    expect(
      value.closest("dl")?.querySelectorAll('time[datetime="2026-08-31"]'),
    ).toHaveLength(2);
    expect(
      value.closest("dl")?.querySelector('time[datetime="2026-07-31"]')
        ?.textContent,
    ).toBe("31/07/2026");
    expect(screen.getByText(/Não é rendimento/)).toBeTruthy();
    expect(screen.queryByText(/Comparação parcial/)).toBeNull();

    const summary = screen.getByText("Fontes, cobertura e cálculo");
    const details = summary.closest("details");
    expect(details?.open).toBe(false);
    expect(screen.getByText(/B3, Valor informado/).closest("details")).toBe(
      details,
    );
    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole("link", { name: "Ver carteira" }),
    );
    await user.tab();
    expect(document.activeElement).toBe(summary);
    await user.click(summary);
    expect(details?.open).toBe(true);
    expect(screen.getByText(/não separa aportes de rendimentos/)).toBeTruthy();
    expect(screen.getByText(/B3, Valor informado/)).toBeTruthy();
    expect(
      screen.getByText(/3 de 3 posições com valor conhecido/),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Ver carteira" }).getAttribute("href"),
    ).toBe("/carteira");
    expect(api.request).toHaveBeenCalledWith(
      "/api/portfolio/monthly-review?period=2026-08",
      undefined,
      "Não foi possível carregar os fechamentos da carteira.",
    );
  });

  it("shows empty and missing snapshot states", async () => {
    api.request.mockResolvedValueOnce(review("no_history"));
    renderReview();
    expect(
      await screen.findByText(
        "Ainda não há retratos mensais da carteira para consultar.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText("Patrimônio conhecido")).toBeNull();
    expect(screen.queryByText("Fontes, cobertura e cálculo")).toBeNull();
    cleanup();

    api.request.mockResolvedValueOnce(
      review("missing_snapshot", { current: null, previous: null }),
    );
    renderReview();
    expect(
      await screen.findByText(
        "Não há retrato da carteira registrado em agosto de 2026.",
      ),
    ).toBeTruthy();
  });

  it("shows the first observed value when no previous month exists", async () => {
    api.request.mockResolvedValueOnce(
      review("no_previous_close", {
        availablePeriods: [month],
        previous: null,
        observedChangeCents: null,
      }),
    );
    renderReview();

    expect(await screen.findByText(/primeiro retrato disponível/)).toBeTruthy();
    expect(screen.getByText(/1\.250,50/)).toBeTruthy();
    expect(screen.queryByText(/Diferença patrimonial observada/)).toBeNull();
  });

  it("keeps the first-snapshot message when its current summary is missing", async () => {
    api.request.mockResolvedValueOnce(
      review("no_previous_close", {
        current: null,
        previous: null,
        observedChangeCents: null,
      }),
    );
    renderReview();

    expect(await screen.findByText(/primeiro retrato disponível/)).toBeTruthy();
  });

  it("labels partial comparison and shows coverage gaps", async () => {
    api.request.mockResolvedValueOnce(
      review("partial", {
        dateAlignment: "different_dates",
        current: {
          ...current,
          sources: [],
          positionCount: 4,
          valuedPositionCount: 2,
          unvaluedPositionCount: 2,
        },
      }),
    );
    renderReview();

    const warning = await screen.findByText(/Comparação parcial/);
    expect(screen.getAllByRole("status")).toEqual([warning]);
    expect(warning.closest("details")).toBeNull();
    const details = screen
      .getByText("Fontes, cobertura e cálculo")
      .closest("details");
    expect(details?.open).toBe(false);
    expect(
      screen
        .getByText(/No período anterior, 3 de 3 posições/)
        .closest("details"),
    ).toBe(details);
    expect(
      screen.getByText(/2 de 4 posições com valor conhecido/),
    ).toBeTruthy();
    expect(
      screen.getByText(/No período anterior, 3 de 3 posições/),
    ).toBeTruthy();
    expect(screen.getByText(/Fontes: não informadas/)).toBeTruthy();
  });

  it("explains insufficient values and tolerates a missing current summary", async () => {
    api.request.mockResolvedValueOnce(
      review("insufficient_values", {
        current: { ...current, knownValueCents: null },
        previous: { ...previous, knownValueCents: null },
        observedChangeCents: null,
      }),
    );
    renderReview();

    expect(
      await screen.findByText(/não bastam para calcular a diferença/),
    ).toBeTruthy();
    expect(screen.getByText("—")).toBeTruthy();

    cleanup();
    api.request.mockResolvedValueOnce(
      review("insufficient_values", {
        current: null,
        previous: null,
        observedChangeCents: null,
      }),
    );
    renderReview();
    expect(
      await screen.findByText(/não bastam para calcular a diferença/),
    ).toBeTruthy();
  });

  it("uses directional icons without turning a difference into a judgment", async () => {
    api.request.mockResolvedValueOnce(
      review("ready", { observedChangeCents: "-5000" }),
    );
    const negative = renderReview();
    expect(
      await screen.findByRole("img", {
        name: /Diferença patrimonial observada: -R\$\s50,00/,
      }),
    ).toBeTruthy();
    negative.unmount();

    api.request.mockResolvedValueOnce(
      review("ready", { observedChangeCents: "0" }),
    );
    renderReview();
    expect(
      await screen.findByRole("img", {
        name: /Diferença patrimonial observada: R\$\s0,00/,
      }),
    ).toBeTruthy();
  });

  it("preserves a client-safe message from the first-party API", async () => {
    api.request.mockRejectedValueOnce(new ApiError("Falha segura.", 502));
    renderReview();

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Falha segura.",
    );
  });

  it("shows the empty-history fallback when the query resolves without data", async () => {
    api.request.mockResolvedValueOnce(null);
    renderReview();

    expect(
      await screen.findByText(
        "Não há retratos mensais da carteira disponíveis para este mês.",
      ),
    ).toBeTruthy();
  });

  it("renders loading and retries a safe error message", async () => {
    const user = userEvent.setup();
    let resolveRequest: ((value: MonthlyPortfolioReview) => void) | undefined;
    api.request
      .mockImplementationOnce(
        () =>
          new Promise<MonthlyPortfolioReview>(
            (resolve) => (resolveRequest = resolve),
          ),
      )
      .mockRejectedValueOnce(new Error("detalhe interno"))
      .mockResolvedValueOnce(review("no_history"));

    const view = renderReview();
    expect(
      screen.getByRole("status", {
        name: "Carregando revisão mensal da carteira",
      }),
    ).toBeTruthy();
    resolveRequest?.(review());
    expect(
      await screen.findByText(/Diferença patrimonial observada/),
    ).toBeTruthy();

    view.unmount();
    const failedClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
    api.request.mockRejectedValueOnce(new Error("detalhe interno"));
    const failedView = render(
      <QueryClientProvider client={failedClient}>
        <FinancialMonthlyPortfolioReview month={month} />
      </QueryClientProvider>,
    );
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Não foi possível carregar a revisão da carteira.",
    );
    expect(screen.queryByText("detalhe interno")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(
      await screen.findByText(/Ainda não há retratos mensais/),
    ).toBeTruthy();
    failedView.unmount();
  });
});

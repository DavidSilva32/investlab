// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { createElement, type ComponentProps } from "react";
import userEvent from "@testing-library/user-event";
import { Children, isValidElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  chartPoints,
  MonthlyPortfolioReview,
} from "@/app/(private)/portfolio/_components/monthly-portfolio-review";
import type {
  MonthlyPortfolioReview as MonthlyPortfolioReviewData,
  MonthlyPortfolioSnapshotSummary,
} from "@/backend/services/monthly-portfolio-review";

const selectedYearCallback = vi.hoisted(() => ({
  current: null as ((year: string) => void) | null,
}));

vi.mock("@/components/ui/select", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/components/ui/select")>();
  return {
    ...actual,
    Select: (props: ComponentProps<typeof actual.Select>) => {
      selectedYearCallback.current = props.onValueChange ?? null;
      return createElement(actual.Select, props);
    },
  };
});

vi.mock("recharts", () => {
  const Chart = ({
    children,
    data,
    type,
  }: {
    children: React.ReactNode;
    data: Array<{ month: string; value: number | null }>;
    type: string;
  }) => (
    <div
      aria-label="Gráfico da evolução do patrimônio conhecido"
      data-months={data.map((point) => point.month).join(",")}
      data-values={data.map((point) => point.value ?? "null").join(",")}
      data-testid={`${type}-chart`}
    >
      {type === "area"
        ? Children.toArray(children).filter(
            (child) => !isValidElement(child) || child.type !== "defs",
          )
        : children}
    </div>
  );
  return {
    Area: ({
      dot,
      fill,
      isAnimationActive,
    }: {
      dot: boolean | object;
      fill: string;
      isAnimationActive: boolean;
    }) => (
      <span
        data-testid="area-series"
        data-animation={String(isAnimationActive)}
        data-dot={dot === false ? "hidden" : "visible"}
        data-fill={fill}
      />
    ),
    AreaChart: (props: Omit<Parameters<typeof Chart>[0], "type">) => (
      <Chart {...props} type="area" />
    ),
    Bar: ({ isAnimationActive }: { isAnimationActive: boolean }) => (
      <span
        data-testid="bar-series"
        data-animation={String(isAnimationActive)}
      />
    ),
    BarChart: (props: Omit<Parameters<typeof Chart>[0], "type">) => (
      <Chart {...props} type="bar" />
    ),
    CartesianGrid: () => null,
    Legend: () => null,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div>{children}</div>
    ),
    Tooltip: ({ content }: { content: React.ReactNode }) => <>{content}</>,
    XAxis: ({
      dataKey,
      tickFormatter,
    }: {
      dataKey: string;
      tickFormatter: (value: string) => string;
    }) => (
      <span data-testid={`x-axis-${dataKey}`}>{tickFormatter("2026-07")}</span>
    ),
    YAxis: ({
      tickFormatter,
    }: {
      tickFormatter: (value: number) => string;
    }) => <span data-testid="y-axis">{tickFormatter(60000)}</span>,
  };
});

vi.mock("@/components/ui/chart", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/ui/chart")>();
  return {
    ...actual,
    ChartTooltipContent: (props: Record<string, unknown>) => {
      const labelFormatter = props.labelFormatter as (
        label: unknown,
      ) => React.ReactNode;
      const formatter = props.formatter as (
        value: number,
        name: string,
        item: {
          payload: {
            cents: string;
            isPartial: boolean;
            referenceDate: string | null;
          };
        },
        index: number,
        payload: unknown[],
      ) => React.ReactNode;
      return (
        <span data-testid="chart-tooltip">
          {labelFormatter("2026-07")} / {labelFormatter(2026)} /{" "}
          {formatter(
            12.5,
            "value",
            {
              payload: {
                cents: "125050",
                isPartial: true,
                referenceDate: "2026-07-31",
              },
            },
            0,
            [],
          )}
          {formatter(
            12.5,
            "value",
            {
              payload: {
                cents: "125050",
                isPartial: false,
                referenceDate: null,
              },
            },
            1,
            [],
          )}
        </span>
      );
    },
  };
});

const flowExplanation =
  "Não é possível separar aportes de rendimento com os dados disponíveis.";
const summary = (
  overrides: Partial<MonthlyPortfolioSnapshotSummary> = {},
): MonthlyPortfolioSnapshotSummary => {
  const referenceDate = overrides.referenceDate ?? "2026-08-31";
  return {
    referenceDate,
    importedAt: "2026-09-01T12:00:00.000Z",
    sources: ["B3"],
    sourceReferences: [
      {
        source: "B3",
        referenceDate,
        recordedAt: "2026-09-01T12:00:00.000Z",
        importedAt: "2026-09-02T12:00:00.000Z",
      },
    ],
    positionCount: 2,
    valuedPositionCount: 2,
    unvaluedPositionCount: 0,
    knownValueCents: "125050",
    valuationMethods: ["FECHAMENTO"],
    manualPositionDates: [],
    manualConversionDates: [],
    valuationReferenceDates: [referenceDate],
    ...overrides,
  };
};
const review = (
  overrides: Partial<MonthlyPortfolioReviewData> = {},
): MonthlyPortfolioReviewData => {
  const availablePeriods = overrides.availablePeriods ?? ["2026-08", "2026-07"];
  const selectedPeriod =
    overrides.selectedPeriod === undefined
      ? "2026-08"
      : overrides.selectedPeriod;
  const current =
    overrides.current === undefined ? summary() : overrides.current;
  const previous =
    overrides.previous === undefined
      ? summary({ referenceDate: "2026-07-31", knownValueCents: "120050" })
      : overrides.previous;
  const toHistoryPoint = (
    period: string,
    snapshot: MonthlyPortfolioSnapshotSummary,
  ) => ({
    period,
    summary: snapshot,
    completeness:
      snapshot.knownValueCents !== null && snapshot.unvaluedPositionCount === 0
        ? ("complete" as const)
        : ("partial" as const),
  });
  const currentPeriod =
    selectedPeriod ?? current?.referenceDate.slice(0, 7) ?? "2026-08";
  const previousPeriod = availablePeriods.find(
    (period) => period < currentPeriod,
  );
  const history =
    overrides.history ??
    [
      ...(previous
        ? [
            toHistoryPoint(
              previousPeriod ?? previous.referenceDate.slice(0, 7),
              previous,
            ),
          ]
        : []),
      ...(current ? [toHistoryPoint(currentPeriod, current)] : []),
    ].sort((left, right) => left.period.localeCompare(right.period));

  return {
    availablePeriods,
    history,
    selectedPeriod,
    untrackedManualPositionCount: 0,
    status: "ready",
    dateAlignment: "aligned",
    compositionCoverage: "equivalent",
    valuationMethodCoverage: "equivalent",
    current,
    previous,
    observedChangeCents: "5000",
    gapMonths: 0,
    flowSeparation: { status: "unavailable", explanation: flowExplanation },
    ...overrides,
  };
};
const renderReview = (
  data: MonthlyPortfolioReviewData | undefined,
  options: { loading?: boolean; error?: string } = {},
) => {
  const onPeriodChange = vi.fn();
  const onRetry = vi.fn();
  const result = render(
    <MonthlyPortfolioReview
      review={data}
      selectedPeriod={null}
      loading={options.loading ?? false}
      error={options.error}
      onPeriodChange={onPeriodChange}
      onRetry={onRetry}
    />,
  );
  return { ...result, onPeriodChange, onRetry };
};

describe("MonthlyPortfolioReview", () => {
  beforeEach(() => {
    HTMLElement.prototype.hasPointerCapture = () => false;
    HTMLElement.prototype.setPointerCapture = () => undefined;
    HTMLElement.prototype.releasePointerCapture = () => undefined;
    HTMLElement.prototype.scrollIntoView = () => undefined;
  });
  afterEach(cleanup);

  it("keeps singleton bars static and honors reduced motion in both modes", async () => {
    const media = {
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => media),
    );
    const user = userEvent.setup();
    renderReview(review());
    expect(screen.getByTestId("area-series").dataset.animation).toBe("true");
    await user.click(screen.getByRole("button", { name: /barra/i }));
    expect(screen.getByTestId("bar-series").dataset.animation).toBe("true");
    cleanup();
    renderReview(review({ previous: null }));
    expect(screen.getByTestId("area-series").dataset.animation).toBe("false");
    await user.click(screen.getByRole("button", { name: /barra/i }));
    expect(screen.getByTestId("bar-series").dataset.animation).toBe("false");
    cleanup();
    media.matches = true;
    renderReview(review());
    expect(screen.getByTestId("area-series").dataset.animation).toBe("false");
    await user.click(screen.getByRole("button", { name: /barra/i }));
    expect(screen.getByTestId("bar-series").dataset.animation).toBe("false");
    vi.unstubAllGlobals();
  });

  it("shows loading, reports no history and lets the user retry errors", async () => {
    const { rerender } = renderReview(undefined, { loading: true });
    expect(screen.getByRole("status").textContent).toContain("Carregando");

    rerender(
      <MonthlyPortfolioReview
        review={review({
          status: "no_history",
          current: null,
          previous: null,
          availablePeriods: [],
          selectedPeriod: null,
        })}
        selectedPeriod={null}
        loading={false}
        onPeriodChange={vi.fn()}
        onRetry={vi.fn()}
      />,
    );
    expect(
      screen.getByText(/Importe um fechamento para ver sua evolução/),
    ).toBeTruthy();

    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(
      <MonthlyPortfolioReview
        review={undefined}
        selectedPeriod={null}
        loading={false}
        error="Falha ao carregar."
        onPeriodChange={vi.fn()}
        onRetry={onRetry}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("keeps the historical summary compact and omits the technical disclosure", () => {
    renderReview(review());
    expect(screen.getByText("Evolução patrimonial")).toBeTruthy();
    expect(
      screen.getByRole("img", { name: /Diferença observada: \+R\$/ }),
    ).toBeTruthy();
    expect(screen.getAllByText(/R\$\s?1\.250,50/).length).toBeGreaterThan(0);
    expect(screen.getByTestId("area-chart").getAttribute("data-months")).toBe(
      "2026-07,2026-08",
    );
    expect(
      screen
        .getByRole("button", { name: "Gráfico de área" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.queryByText(/posições com valor conhecido/)).toBeNull();
    expect(screen.getByTestId("x-axis-month").textContent).toMatch(/jul/i);
    expect(screen.getByTestId("x-axis-month").textContent).not.toMatch(/26/);
    expect(screen.getByTestId("y-axis").textContent).toMatch(/R\$/);
    expect(screen.getByTestId("chart-tooltip").textContent).toMatch(
      /julho de 2026.*R\$\s1\.250,50.*parcial.*31\/07\/2026.*R\$\s1\.250,50/,
    );
    expect(document.querySelector("details")).toBeNull();
    expect(screen.queryByText(/registro em 01\/09\/2026/)).toBeNull();
    expect(screen.queryByText(/importada em 02\/09\/2026/)).toBeNull();
    expect(screen.queryByText(new RegExp(flowExplanation))).toBeNull();
    expect(
      screen.getByRole("combobox", { name: "Ano de referência" }),
    ).toBeTruthy();
  });

  it("switches the historical comparison between area and bar charts", async () => {
    const user = userEvent.setup();
    renderReview(review());

    await user.click(screen.getByRole("button", { name: "Gráfico de barras" }));

    expect(screen.getByTestId("bar-chart")).toBeTruthy();
    expect(screen.queryByTestId("area-chart")).toBeNull();
    expect(
      screen
        .getByRole("button", { name: "Gráfico de barras" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      screen
        .getByRole("button", { name: "Gráfico de área" })
        .getAttribute("aria-pressed"),
    ).toBe("false");
    await user.click(screen.getByRole("button", { name: "Gráfico de área" }));
    expect(screen.getByTestId("area-chart")).toBeTruthy();
  });

  it("plots all recorded months and leaves gaps blank instead of interpolating them", () => {
    const current = summary({
      referenceDate: "2026-04-30",
      knownValueCents: "12500",
    });
    const previous = summary({
      referenceDate: "2026-01-31",
      knownValueCents: "10000",
    });
    renderReview(
      review({
        selectedPeriod: "2026-04",
        availablePeriods: ["2026-04", "2026-01"],
        current,
        previous,
        history: [
          {
            period: "2026-01",
            summary: previous,
            completeness: "complete",
          },
          {
            period: "2026-04",
            summary: current,
            completeness: "complete",
          },
        ],
      }),
    );

    const chart = screen.getByTestId("area-chart");
    expect(chart.getAttribute("data-months")).toBe(
      "2026-01,2026-02,2026-03,2026-04",
    );
    expect(chart.getAttribute("data-values")).toBe("100,null,null,125");
    expect(
      screen.getByText(/fevereiro de 2026: sem fechamento registrado/),
    ).toBeTruthy();
    expect(screen.getByText(/rentabilidade/i).className).toContain("sr-only");
  });

  it("trims months outside the first and last observed value and keeps internal gaps", () => {
    const history = [
      {
        period: "2026-05",
        summary: summary({
          referenceDate: "2026-05-31",
          knownValueCents: "20000",
        }),
        completeness: "complete" as const,
      },
      {
        period: "2026-04",
        summary: summary({
          referenceDate: "2026-04-30",
          knownValueCents: null,
          positionCount: 1,
          valuedPositionCount: 0,
          unvaluedPositionCount: 1,
        }),
        completeness: "partial" as const,
      },
      {
        period: "2026-03",
        summary: summary({
          referenceDate: "2026-03-31",
          knownValueCents: "15000",
        }),
        completeness: "complete" as const,
      },
    ];

    expect(
      chartPoints(history, "2026").map(({ month, value }) => [month, value]),
    ).toEqual([
      ["2026-03", 150],
      ["2026-04", null],
      ["2026-05", 200],
    ]);
  });

  it("keeps the gradient area fill and dots when only two observed values are available", () => {
    const first = summary({
      referenceDate: "2026-09-30",
      knownValueCents: "6200000",
    });
    const second = summary({
      referenceDate: "2026-10-31",
      knownValueCents: "7000000",
    });
    renderReview(
      review({
        selectedPeriod: "2026-10",
        availablePeriods: ["2026-09", "2026-10"],
        current: second,
        previous: first,
        history: [
          { period: "2026-09", summary: first, completeness: "complete" },
          { period: "2026-10", summary: second, completeness: "complete" },
        ],
      }),
    );

    expect(screen.getByTestId("area-chart").getAttribute("data-months")).toBe(
      "2026-09,2026-10",
    );
    expect(screen.getByTestId("area-series").getAttribute("data-fill")).toMatch(
      /^url\(#portfolio-area-.+\)$/,
    );
    expect(screen.getByTestId("area-series").getAttribute("data-dot")).toBe(
      "visible",
    );
  });

  it("uses the complete chronological history when no year can be selected", () => {
    const dec = summary({
      referenceDate: "2024-12-31",
      knownValueCents: "10000",
    });
    const mar = summary({
      referenceDate: "2025-03-31",
      knownValueCents: "12500",
    });
    const jan = summary({
      referenceDate: "2025-01-31",
      knownValueCents: null,
      positionCount: 1,
      valuedPositionCount: 0,
      unvaluedPositionCount: 1,
    });
    renderReview(
      review({
        availablePeriods: [],
        selectedPeriod: null,
        current: mar,
        previous: dec,
        history: [
          { period: "2025-01", summary: jan, completeness: "partial" },
          { period: "2024-12", summary: dec, completeness: "complete" },
          { period: "2025-03", summary: mar, completeness: "complete" },
        ],
      }),
    );

    expect(
      screen.queryByRole("combobox", { name: "Ano de referÃªncia" }),
    ).toBeNull();
    expect(screen.getByTestId("area-chart").getAttribute("data-months")).toBe(
      "2024-12,2025-01,2025-02,2025-03",
    );
    expect(screen.getByTestId("area-chart").getAttribute("data-values")).toBe(
      "100,null,null,125",
    );
  });

  it("ignores a stale year that has no available period", () => {
    const onPeriodChange = vi.fn();
    render(
      <MonthlyPortfolioReview
        review={review({ availablePeriods: ["2026-08", "2025-12"] })}
        selectedPeriod={null}
        loading={false}
        onPeriodChange={onPeriodChange}
        onRetry={vi.fn()}
      />,
    );

    act(() => selectedYearCallback.current?.("1900"));

    expect(onPeriodChange).not.toHaveBeenCalled();
  });

  it("returns no chart points for an empty full-history input", () => {
    expect(chartPoints([], undefined)).toEqual([]);
  });

  it("keeps the selected year visible when every monthly value is unknown", () => {
    const history = [
      {
        period: "2026-02",
        summary: summary({
          referenceDate: "2026-02-28",
          knownValueCents: null,
          valuedPositionCount: 0,
        }),
        completeness: "partial" as const,
      },
      {
        period: "2026-03",
        summary: summary({
          referenceDate: "2026-03-31",
          knownValueCents: null,
          valuedPositionCount: 0,
        }),
        completeness: "partial" as const,
      },
    ];

    const points = chartPoints(history, "2026");
    expect(points).toHaveLength(12);
    expect(points.slice(0, 3)).toEqual([
      expect.objectContaining({ month: "2026-01", value: null }),
      expect.objectContaining({ month: "2026-02", value: null }),
      expect.objectContaining({ month: "2026-03", value: null }),
    ]);
  });

  it("keeps partially known history as an exact partial point without treating it as zero", () => {
    const partial = summary({
      referenceDate: "2026-03-31",
      knownValueCents: "12345",
      positionCount: 3,
      valuedPositionCount: 2,
      unvaluedPositionCount: 1,
    });
    const earlier = summary({
      referenceDate: "2026-01-31",
      knownValueCents: "10000",
    });
    const unvalued = summary({
      referenceDate: "2026-02-28",
      knownValueCents: null,
      positionCount: 1,
      valuedPositionCount: 0,
      unvaluedPositionCount: 1,
    });
    renderReview(
      review({
        selectedPeriod: "2026-03",
        availablePeriods: ["2026-03", "2026-02", "2026-01"],
        current: partial,
        previous: unvalued,
        status: "partial",
        history: [
          { period: "2026-01", summary: earlier, completeness: "complete" },
          { period: "2026-02", summary: unvalued, completeness: "partial" },
          { period: "2026-03", summary: partial, completeness: "partial" },
        ],
      }),
    );

    expect(screen.getByTestId("area-chart").getAttribute("data-values")).toBe(
      "100,null,123.45",
    );
    expect(screen.getByText(/valor parcial/)).toBeTruthy();
    expect(
      screen.getByText(/Comparação parcial: Algumas posições estão sem valor/),
    ).toBeTruthy();
  });

  it("shows only the selected year in chronological monthly order for both charts", async () => {
    const history = Array.from({ length: 24 }, (_, index) => {
      const monthIndex = index + 1;
      const year = 2024 + Math.floor(index / 12);
      const month = String(((monthIndex - 1) % 12) + 1).padStart(2, "0");
      const period = `${year}-${month}`;
      return {
        period,
        summary: summary({
          referenceDate: `${period}-28`,
          knownValueCents: String((index + 1) * 10000),
        }),
        completeness: "complete" as const,
      };
    });
    const selected = history[history.length - 1];
    renderReview(
      review({
        availablePeriods: history.map(({ period }) => period).reverse(),
        selectedPeriod: selected.period,
        current: selected.summary,
        previous: history[history.length - 2].summary,
        history: [...history].reverse(),
      }),
    );

    const scrollRegion = screen.getByRole("region", {
      name: "Evolução mensal no ano selecionado",
    });
    expect(scrollRegion.className).toContain("overflow-x-auto");
    expect(
      document.querySelector("[data-chart]")?.getAttribute("style"),
    ).toContain("min-width: 528px");
    const renderedMonths = screen
      .getByTestId("area-chart")
      .getAttribute("data-months");
    expect(renderedMonths).not.toBeNull();
    expect(renderedMonths?.split(",")).toHaveLength(12);
    expect(renderedMonths?.split(",")[0]).toBe("2025-01");
    expect(renderedMonths?.split(",")[11]).toBe("2025-12");

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Gráfico de barras" }));
    expect(screen.getByTestId("bar-chart").getAttribute("data-months")).toBe(
      renderedMonths,
    );
  });

  it("does not invent a difference if the service has no comparable delta", () => {
    renderReview(review({ observedChangeCents: null }));

    expect(screen.getByTestId("area-chart")).toBeTruthy();
    expect(screen.queryByText(/Diferença/)).toBeNull();
    expect(screen.queryByText(/R\$ 0,00/)).toBeNull();
  });

  it("lets the user select a year and uses its last available month for the summary", async () => {
    const user = userEvent.setup();
    const { onPeriodChange } = renderReview(
      review({
        availablePeriods: ["2026-08", "2026-07", "2025-12", "2025-01"],
        history: ["2025-01", "2025-12", "2026-07", "2026-08"].map((period) => ({
          period,
          summary: summary({ referenceDate: `${period}-28` }),
          completeness: "complete" as const,
        })),
      }),
    );
    await user.click(
      screen.getByRole("combobox", { name: "Ano de referência" }),
    );
    await user.click(screen.getByRole("option", { name: "2025" }));
    expect(onPeriodChange).toHaveBeenCalledWith("2025-12");
  });

  it("shows a single close as an isolated point and can switch to one bar", async () => {
    const user = userEvent.setup();
    renderReview(
      review({
        status: "no_previous_close",
        availablePeriods: ["2026-09"],
        selectedPeriod: "2026-09",
        current: summary({ referenceDate: "2026-09-30" }),
        previous: null,
        observedChangeCents: null,
      }),
    );
    const title = screen.getByRole("heading", {
      name: "Evolução patrimonial",
    });
    const header = title.parentElement?.parentElement?.parentElement;
    expect(header?.className).toContain("flex-row");
    expect(header?.className).not.toContain("flex-col");
    expect(header?.className).not.toContain("p-6");
    expect(screen.getByText("2026")).toBeTruthy();
    expect(screen.getByText("R$ 1.250,50")).toBeTruthy();
    expect(screen.getByTestId("area-chart").getAttribute("data-months")).toBe(
      "2026-09",
    );
    expect(screen.getByTestId("area-series").getAttribute("data-dot")).toBe(
      "visible",
    );
    expect(
      screen
        .getByRole("button", { name: "Gráfico de área" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    await user.click(screen.getByRole("button", { name: "Gráfico de barras" }));
    expect(screen.queryByTestId("area-chart")).toBeNull();
    expect(screen.getByTestId("bar-chart").getAttribute("data-months")).toBe(
      "2026-09",
    );
    expect(
      screen
        .getByRole("button", { name: "Gráfico de barras" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.queryByText(/Registre outro fechamento/)).toBeNull();
    expect(screen.queryByText("Detalhes dos valores")).toBeNull();
    expect(screen.getByText(/rentabilidade/i).className).toContain("sr-only");
  });

  it("explains missing periods and insufficient values", () => {
    const { rerender } = render(
      <MonthlyPortfolioReview
        review={review({
          status: "missing_snapshot",
          selectedPeriod: "2026-06",
          current: null,
          previous: null,
        })}
        selectedPeriod="2026-06"
        loading={false}
        onPeriodChange={vi.fn()}
        onRetry={vi.fn()}
      />,
    );
    expect(screen.getByText("Sem fechamento neste mês.")).toBeTruthy();

    rerender(
      <MonthlyPortfolioReview
        review={review({
          status: "insufficient_values",
          observedChangeCents: null,
          current: summary({ knownValueCents: null, valuedPositionCount: 0 }),
        })}
        selectedPeriod={null}
        loading={false}
        onPeriodChange={vi.fn()}
        onRetry={vi.fn()}
      />,
    );
    expect(
      screen.getByText("Valores insuficientes para comparar."),
    ).toBeTruthy();
  });

  it("labels partial totals and never presents them as the full portfolio", () => {
    renderReview(
      review({
        status: "partial",
        current: summary({
          positionCount: 3,
          valuedPositionCount: 2,
          unvaluedPositionCount: 1,
        }),
        observedChangeCents: "-1000",
      }),
    );
    expect(
      screen.getByRole("img", { name: /Diferença observada: -R\$/ }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        (_, element) =>
          element?.tagName === "SPAN" &&
          element.textContent?.replace(/\u00a0/g, " ") === "-R$ 10,00",
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(/Comparação parcial: Algumas posições estão sem valor/),
    ).toBeTruthy();
  });

  it("uses a neutral icon when the observed difference is zero", () => {
    renderReview(review({ observedChangeCents: "0" }));

    const difference = screen.getByRole("img", {
      name: /Diferença observada: R\$/,
    });
    expect(difference.querySelector(".lucide-minus")).toBeTruthy();
    expect(difference.querySelector(".lucide-arrow-up-right")).toBeNull();
    expect(difference.querySelector(".lucide-arrow-down-right")).toBeNull();
  });

  it("shows the partial reason beside the value and expands the explanation on demand", async () => {
    renderReview(
      review({
        status: "partial",
        untrackedManualPositionCount: 1,
      }),
    );

    expect(
      screen.getByText(/Comparação parcial: Histórico manual incompleto/),
    ).toBeTruthy();
    expect(
      screen.queryByText(
        "Há posições manuais que não foram acompanhadas em todos os fechamentos.",
      ),
    ).toBeNull();
    await userEvent.setup().click(
      screen.getByRole("button", {
        name: "Por que a comparação é parcial?",
      }),
    );
    expect(
      screen.getByText(
        "Há posições manuais que não foram acompanhadas em todos os fechamentos.",
      ),
    ).toBeTruthy();
    expect(screen.getByText(new RegExp(flowExplanation))).toBeTruthy();
  });

  it("explains when source composition cannot be identified", async () => {
    renderReview(
      review({
        status: "partial",
        compositionCoverage: "unknown",
      }),
    );

    expect(
      screen.getByText(
        /Comparação parcial: Cobertura da carteira não confirmada/,
      ),
    ).toBeTruthy();
    await userEvent
      .setup()
      .click(
        screen.getByRole("button", { name: "Por que a comparação é parcial?" }),
      );
    expect(
      screen.getByText("Não foi possível confirmar a composição da carteira."),
    ).toBeTruthy();
  });

  it("explains changed coverage and missing months on demand", async () => {
    const { rerender } = render(
      <MonthlyPortfolioReview
        review={review({ status: "partial", compositionCoverage: "changed" })}
        selectedPeriod={null}
        loading={false}
        onPeriodChange={vi.fn()}
        onRetry={vi.fn()}
      />,
    );
    expect(
      screen.getByText(
        /Comparação parcial: A carteira mudou entre os períodos/,
      ),
    ).toBeTruthy();
    await userEvent
      .setup()
      .click(
        screen.getByRole("button", { name: "Por que a comparação é parcial?" }),
      );
    expect(
      screen.getByText("A composição da carteira mudou entre os fechamentos."),
    ).toBeTruthy();

    rerender(
      <MonthlyPortfolioReview
        review={review({ status: "partial", gapMonths: 1 })}
        selectedPeriod={null}
        loading={false}
        onPeriodChange={vi.fn()}
        onRetry={vi.fn()}
      />,
    );
    expect(
      screen.getByText(/Comparação parcial: Há meses sem fechamento/),
    ).toBeTruthy();
    const detailsTrigger = screen.getByRole("button", {
      name: "Por que a comparação é parcial?",
    });
    if (detailsTrigger.getAttribute("aria-expanded") === "false")
      await userEvent.setup().click(detailsTrigger);
    expect(
      screen.getByText("Há meses sem fechamento no intervalo exibido."),
    ).toBeTruthy();
  });

  it("explains a valuation method change when the closes are otherwise comparable", async () => {
    renderReview(
      review({
        status: "partial",
        valuationMethodCoverage: "changed",
        current: summary({ valuationMethods: ["MTM"] }),
        previous: summary({
          referenceDate: "2026-07-31",
          knownValueCents: "120050",
          valuationMethods: ["CURVA"],
        }),
      }),
    );

    expect(
      screen.getByText(/Comparação parcial: O método de avaliação mudou/),
    ).toBeTruthy();
    await userEvent
      .setup()
      .click(
        screen.getByRole("button", { name: "Por que a comparação é parcial?" }),
      );
    expect(
      screen.getByText("O método de avaliação mudou entre os fechamentos."),
    ).toBeTruthy();
  });

  it("does not attribute the partial comparison only to method when sources also change", async () => {
    renderReview(
      review({
        status: "partial",
        compositionCoverage: "changed",
        valuationMethodCoverage: "changed",
        current: summary({
          sources: ["Valor informado"],
          valuationMethods: ["MANUAL_REPORTED"],
        }),
        previous: summary({ valuationMethods: ["FECHAMENTO"] }),
      }),
    );

    expect(
      screen.getByText(
        /Comparação parcial: A carteira mudou entre os períodos/,
      ),
    ).toBeTruthy();
    await userEvent
      .setup()
      .click(
        screen.getByRole("button", { name: "Por que a comparação é parcial?" }),
      );
    expect(
      screen.getByText("O método de avaliação mudou entre os fechamentos."),
    ).toBeTruthy();
    expect(
      screen.getByText("A composição da carteira mudou entre os fechamentos."),
    ).toBeTruthy();
  });

  it("explains when the valuation method cannot be confirmed", async () => {
    renderReview(
      review({
        status: "partial",
        valuationMethodCoverage: "unknown",
      }),
    );

    expect(
      screen.getByText(
        /Comparação parcial: Não foi possível confirmar o método de avaliação/,
      ),
    ).toBeTruthy();
    await userEvent
      .setup()
      .click(
        screen.getByRole("button", { name: "Por que a comparação é parcial?" }),
      );
    expect(
      screen.getByText("Não foi possível confirmar o método de avaliação."),
    ).toBeTruthy();
  });

  it("keeps unknown historical values blank and the partial warning concise", () => {
    renderReview(
      review({
        status: "partial",
        current: summary({
          positionCount: 0,
          valuedPositionCount: 0,
          knownValueCents: null,
        }),
        observedChangeCents: null,
      }),
    );
    expect(
      screen.getByText(/Comparação parcial: Comparação parcial/),
    ).toBeTruthy();
    expect(screen.getByTestId("area-chart").getAttribute("data-values")).toBe(
      "1200.5",
    );
    expect(screen.queryByTestId("bar-chart")).toBeNull();
  });

  it("shows the date alignment warning beside the value and in details", async () => {
    renderReview(
      review({
        status: "partial",
        dateAlignment: "outdated",
        untrackedManualPositionCount: 0,
        current: summary({
          sourceReferences: [
            {
              source: "Valor informado",
              referenceDate: "2026-07-31",
              recordedAt: "2026-07-31T12:00:00.000Z",
            },
          ],
        }),
      }),
    );

    expect(
      screen.getByText(/Comparação parcial: Datas de avaliação diferentes/),
    ).toBeTruthy();
    await userEvent
      .setup()
      .click(
        screen.getByRole("button", { name: "Por que a comparação é parcial?" }),
      );
    expect(
      screen.getByText(
        "Os valores comparados usam datas de avaliação diferentes ou desatualizadas.",
      ),
    ).toBeTruthy();
  });

  it("explains when a foreign position has no conversion date", async () => {
    renderReview(
      review({
        status: "partial",
        dateAlignment: "unavailable",
        valuationMethodCoverage: "equivalent",
      }),
    );

    expect(
      screen.getByText(/Comparação parcial: Data da conversão não informada/),
    ).toBeTruthy();
    await userEvent
      .setup()
      .click(
        screen.getByRole("button", { name: "Por que a comparação é parcial?" }),
      );
    expect(
      screen.getByText(
        "Falta a data usada para converter valores em outra moeda.",
      ),
    ).toBeTruthy();
  });

  it("explains mixed valuation dates", async () => {
    renderReview(
      review({
        status: "partial",
        dateAlignment: "different_dates",
      }),
    );

    expect(
      screen.getByText(/Comparação parcial: Datas de avaliação diferentes/),
    ).toBeTruthy();
  });

  it("supports an unset period and manual records without a save timestamp", () => {
    renderReview(
      review({
        selectedPeriod: null,
        current: summary({
          sourceReferences: [
            {
              source: "Valor informado",
              referenceDate: "2026-08-31",
              recordedAt: "2026-08-31T12:00:00.000Z",
            },
          ],
        }),
      }),
    );

    expect(screen.getByText("2026").textContent).toBe("2026");
    expect(screen.queryByText("Detalhes dos valores")).toBeNull();
    expect(
      screen.queryByText(/Valor informado: posição avaliada em/),
    ).toBeNull();
  });
});

it("puts partial-review notes in the existing evidence disclosure only when needed", () => {
  const renderEvidence = vi.fn(() => <p>Fontes verificáveis</p>);
  const onPeriodChange = vi.fn(),
    onRetry = vi.fn();
  const { rerender } = render(
    <MonthlyPortfolioReview
      review={review({ status: "partial", untrackedManualPositionCount: 1 })}
      selectedPeriod="2026-08"
      loading={false}
      onPeriodChange={onPeriodChange}
      onRetry={onRetry}
      renderEvidence={renderEvidence}
    />,
  );
  expect(screen.getByText("Fontes verificáveis")).toBeTruthy();
  expect(screen.queryByText("Por que a comparação é parcial?")).toBeNull();
  expect(renderEvidence.mock.lastCall).toEqual([
    expect.arrayContaining([
      expect.stringMatching(/posições manuais/i),
      review().flowSeparation.explanation,
    ]),
  ]);
  rerender(
    <MonthlyPortfolioReview
      review={review()}
      selectedPeriod="2026-08"
      loading={false}
      onPeriodChange={onPeriodChange}
      onRetry={onRetry}
      renderEvidence={renderEvidence}
    />,
  );
  expect(renderEvidence.mock.lastCall).toEqual([[]]);
});

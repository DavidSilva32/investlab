"use client";

import { useReducedMotion } from "@/lib/use-reduced-motion";
import { type ReactNode, useId, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  ChartSpline,
  ChevronDown,
  Minus,
} from "lucide-react";
import type {
  MonthlyPortfolioHistoryPoint,
  MonthlyPortfolioReview as MonthlyPortfolioReviewData,
} from "@/backend/services/monthly-portfolio-review";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ChartContainer,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatCurrencyCents } from "@/lib/portfolio-money";

const dateFormatter = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" });
const monthFormatter = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const axisMonthFormatter = new Intl.DateTimeFormat("pt-BR", {
  month: "short",
  timeZone: "UTC",
});
function formatDate(value: string) {
  return dateFormatter.format(new Date(`${value}T00:00:00Z`));
}

function formatMonth(value: string) {
  return monthFormatter.format(new Date(`${value}-01T00:00:00Z`));
}

function formatAxisMonth(value: string) {
  return axisMonthFormatter.format(new Date(`${value}-01T00:00:00Z`));
}

function availableYears(periods: string[]) {
  return [...new Set(periods.map((period) => period.slice(0, 4)))].sort(
    (left, right) => right.localeCompare(left),
  );
}

function latestPeriodForYear(periods: string[], year: string) {
  return periods
    .filter((period) => period.startsWith(`${year}-`))
    .sort((left, right) => right.localeCompare(left))[0];
}

function formatChange(value: string) {
  const cents = BigInt(value);
  return `${cents > 0n ? "+" : ""}${formatCurrencyCents(cents)}`;
}

export function MonthlyPortfolioReview({
  review,
  selectedPeriod,
  loading,
  error,
  onPeriodChange,
  onRetry,
  renderEvidence,
}: {
  review: MonthlyPortfolioReviewData | undefined;
  selectedPeriod: string | null;
  loading: boolean;
  error?: string;
  onPeriodChange: (period: string) => void;
  onRetry: () => void;
  renderEvidence?: (notes: string[]) => ReactNode;
}) {
  const [chartType, setChartType] = useState<"area" | "bar">("area");
  const chartId = useId().replace(/:/g, "");
  const hasHistory = Boolean(review?.history.length);
  const singleClose = review?.history.length === 1;
  const selectedHistoryPoint = review?.history.find(
    (point) => point.period === review.selectedPeriod,
  );
  const showPartialWarning =
    review?.status === "partial" ||
    selectedHistoryPoint?.completeness === "partial";
  const showSelectedSummary =
    !loading && !error && hasHistory && Boolean(review?.current);
  const years = review ? availableYears(review.availablePeriods) : [];
  const selectedYear =
    (selectedPeriod ?? review?.selectedPeriod)?.slice(0, 4) ?? years[0];
  const periodSelector =
    review && review.availablePeriods.length > 1 ? (
      <div>
        <label className="sr-only" htmlFor="monthly-review-period">
          Ano de referência
        </label>
        <Select
          value={selectedYear}
          onValueChange={(year) => {
            const period = latestPeriodForYear(review.availablePeriods, year);
            if (period) onPeriodChange(period);
          }}
        >
          <SelectTrigger
            id="monthly-review-period"
            className="h-8 w-auto gap-1 border-0 bg-transparent px-1 text-xs text-muted-foreground shadow-none"
          >
            <CalendarDays aria-hidden="true" className="size-3.5" />
            <SelectValue placeholder="Escolha um ano" />
          </SelectTrigger>
          <SelectContent>
            {years.map((year) => (
              <SelectItem key={year} value={year}>
                {year}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    ) : null;

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center gap-x-3 gap-y-2 space-y-0 p-3 sm:px-4 lg:flex-nowrap">
        <div className="flex shrink-0 items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <ChartSpline aria-hidden="true" className="size-4" />
          </span>
          <div>
            <h2 className="text-base font-semibold leading-none tracking-tight">
              Evolução patrimonial
            </h2>
          </div>
        </div>
        {showSelectedSummary && review?.current && (
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 max-sm:order-last max-sm:basis-full">
            {!singleClose && periodSelector ? (
              periodSelector
            ) : (
              <span className="text-xs text-muted-foreground">
                {selectedYear ?? formatDate(review.current.referenceDate)}
              </span>
            )}
            <span className="min-w-0 wrap-anywhere text-base font-semibold tabular-nums tracking-tight">
              {formatCurrencyCents(review.current.knownValueCents)}
            </span>
            {showPartialWarning && review && (
              <span
                role="status"
                className="text-xs font-medium text-status-warning"
              >
                Comparação parcial: {partialExplanation(review)}
              </span>
            )}
            {review.history.length > 1 &&
              review.observedChangeCents !== null && (
                <span
                  role="img"
                  aria-label={`Diferença observada: ${formatChange(review.observedChangeCents)}`}
                  className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-1 text-xs font-medium tabular-nums"
                >
                  {BigInt(review.observedChangeCents) < 0n ? (
                    <ArrowDownRight aria-hidden="true" className="size-3.5" />
                  ) : BigInt(review.observedChangeCents) > 0n ? (
                    <ArrowUpRight aria-hidden="true" className="size-3.5" />
                  ) : (
                    <Minus aria-hidden="true" className="size-3.5" />
                  )}
                  {formatChange(review.observedChangeCents)}
                </span>
              )}
          </div>
        )}
        {!loading && !error && !showSelectedSummary && periodSelector && (
          <div className="ml-auto">{periodSelector}</div>
        )}
        {!loading && !error && hasHistory && (
          <div
            className="ml-auto inline-flex shrink-0 rounded-lg border bg-muted/40 p-1"
            role="group"
            aria-label="Tipo de gráfico"
          >
            <Button
              type="button"
              variant={chartType === "area" ? "secondary" : "ghost"}
              size="icon"
              className="size-8 rounded-md"
              aria-label="Gráfico de área"
              aria-pressed={chartType === "area"}
              onClick={() => setChartType("area")}
            >
              <ChartSpline aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant={chartType === "bar" ? "secondary" : "ghost"}
              size="icon"
              className="size-8 rounded-md"
              aria-label="Gráfico de barras"
              aria-pressed={chartType === "bar"}
              onClick={() => setChartType("bar")}
            >
              <ChartNoAxesColumnIncreasing aria-hidden="true" />
            </Button>
          </div>
        )}
      </CardHeader>
      <CardContent className="min-w-0 space-y-3">
        {loading && (
          <div
            role="status"
            aria-label="Carregando histórico da carteira"
            aria-busy="true"
            className="space-y-3"
          >
            <span className="sr-only">Carregando histórico…</span>
            <div className="rounded-lg border p-3">
              <div className="flex items-center justify-between gap-3">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-8 w-28" />
              </div>
              <Skeleton className="mt-4 h-44 w-full sm:h-52" />
            </div>
          </div>
        )}
        {error && (
          <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={onRetry}>
              Tentar novamente
            </Button>
          </div>
        )}
        {!loading && !error && review?.status === "no_history" && (
          <p
            className="flex items-center gap-2 text-sm text-muted-foreground"
            role="status"
          >
            <CalendarDays aria-hidden="true" className="size-4 shrink-0" />
            Importe um fechamento para ver sua evolução.
          </p>
        )}
        {!loading && !error && review?.status === "missing_snapshot" && (
          <p
            className="flex items-center gap-2 text-sm text-muted-foreground"
            role="status"
          >
            <CalendarDays aria-hidden="true" className="size-4 shrink-0" />
            Sem fechamento neste mês.
          </p>
        )}
        {!loading && !error && hasHistory && review && (
          <PortfolioEvolutionChart
            type={chartType}
            id={chartId}
            history={review.history}
            year={selectedYear ?? review.selectedPeriod?.slice(0, 4)}
          />
        )}
        {!loading &&
          !error &&
          !renderEvidence &&
          showPartialWarning &&
          review && (
            <Collapsible className="border-t pt-2 text-sm text-muted-foreground">
              <CollapsibleTrigger className="group flex min-h-10 cursor-pointer items-center gap-2 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                Por que a comparação é parcial?
                <ChevronDown
                  aria-hidden="true"
                  className="size-4 transition-transform group-data-[state=open]:rotate-180"
                />
              </CollapsibleTrigger>
              <CollapsibleContent className="space-y-2 pb-2">
                {partialDetails(review).map((detail) => (
                  <p key={detail}>{detail}</p>
                ))}
                <p>{review.flowSeparation.explanation}</p>
              </CollapsibleContent>
            </Collapsible>
          )}
        {!loading && !error && review?.status === "insufficient_values" && (
          <p
            className="flex items-center gap-2 text-xs text-muted-foreground"
            role="status"
          >
            <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
            Valores insuficientes para comparar.
          </p>
        )}
        {!loading &&
          !error &&
          renderEvidence?.(
            showPartialWarning && review
              ? [...partialDetails(review), review.flowSeparation.explanation]
              : [],
          )}
      </CardContent>
    </Card>
  );
}

type EvolutionPoint =
  | {
      month: string;
      value: number | null;
      cents: string | null;
      referenceDate: string;
      isPartial: boolean;
      hasRecord: true;
    }
  | {
      month: string;
      value: null;
      cents: null;
      referenceDate: null;
      isPartial: false;
      hasRecord: false;
    };

const evolutionChartConfig = {
  value: { label: "Patrimônio conhecido", color: "var(--primary)" },
} satisfies ChartConfig;

function centsToChartValue(cents: string) {
  const value = BigInt(cents);
  const whole = value / 100n;
  const fractional = value % 100n;
  return Number(whole) + Number(fractional) / 100;
}

export function chartPoints(
  history: MonthlyPortfolioHistoryPoint[],
  year: string | undefined,
): EvolutionPoint[] {
  const trimUnobservedEdges = (points: EvolutionPoint[]) => {
    const firstObservedIndex = points.findIndex(
      (point) => point.value !== null,
    );
    if (firstObservedIndex === -1) return points;

    let lastObservedIndex = firstObservedIndex;
    for (
      let index = firstObservedIndex + 1;
      index < points.length;
      index += 1
    ) {
      if (points[index].value !== null) lastObservedIndex = index;
    }
    return points.slice(firstObservedIndex, lastObservedIndex + 1);
  };
  const sortedHistory = [...history].sort((left, right) =>
    left.period.localeCompare(right.period),
  );
  const pointsByMonth = new Map(
    sortedHistory
      .filter((point) => !year || point.period.startsWith(`${year}-`))
      .map((point) => [point.period, point]),
  );
  if (year) {
    const points: EvolutionPoint[] = Array.from({ length: 12 }, (_, index) => {
      const period = `${year}-${String(index + 1).padStart(2, "0")}`;
      const historyPoint = pointsByMonth.get(period);
      if (!historyPoint) {
        return {
          month: period,
          value: null,
          cents: null,
          referenceDate: null,
          isPartial: false,
          hasRecord: false,
        };
      }
      const { summary } = historyPoint;
      return {
        month: period,
        value:
          summary.knownValueCents === null
            ? null
            : centsToChartValue(summary.knownValueCents),
        cents: summary.knownValueCents,
        referenceDate: summary.referenceDate,
        isPartial: historyPoint.completeness === "partial",
        hasRecord: true,
      };
    });
    return trimUnobservedEdges(points);
  }

  if (sortedHistory.length === 0) return [];
  const [firstYear, firstMonth] = sortedHistory[0].period
    .split("-")
    .map(Number);
  const lastPoint = sortedHistory[sortedHistory.length - 1];
  const [lastYear, lastMonth] = lastPoint.period.split("-").map(Number);
  const points: EvolutionPoint[] = [];
  let currentYear = firstYear;
  let month = firstMonth;

  while (
    currentYear < lastYear ||
    (currentYear === lastYear && month <= lastMonth)
  ) {
    const period = `${currentYear}-${String(month).padStart(2, "0")}`;
    const historyPoint = pointsByMonth.get(period);
    if (historyPoint) {
      const { summary } = historyPoint;
      points.push({
        month: period,
        value:
          summary.knownValueCents === null
            ? null
            : centsToChartValue(summary.knownValueCents),
        cents: summary.knownValueCents,
        referenceDate: summary.referenceDate,
        isPartial: historyPoint.completeness === "partial",
        hasRecord: true,
      });
    } else {
      points.push({
        month: period,
        value: null,
        cents: null,
        referenceDate: null,
        isPartial: false,
        hasRecord: false,
      });
    }

    if (month === 12) {
      currentYear += 1;
      month = 1;
    } else {
      month += 1;
    }
  }

  return trimUnobservedEdges(points);
}

function PortfolioEvolutionChart({
  type,
  id,
  history,
  year,
}: {
  type: "area" | "bar";
  id: string;
  history: MonthlyPortfolioHistoryPoint[];
  year: string | undefined;
}) {
  const reducedMotion = useReducedMotion();
  const points = chartPoints(history, year);
  const observedValueCount = points.filter(
    (point) => point.value !== null,
  ).length;
  const sparseHistory = observedValueCount <= 2;
  const singleValue = observedValueCount === 1;
  const animate = !reducedMotion && observedValueCount > 1;
  const minimumChartWidth = Math.max(320, points.length * 44);
  const tooltip = (
    <ChartTooltipContent
      labelFormatter={(label) =>
        typeof label === "string" ? formatMonth(label) : ""
      }
      formatter={(_value, _name, item) => {
        const point = item.payload as EvolutionPoint;
        const amount = formatCurrencyCents(point.cents);
        const referenceDate = point.referenceDate
          ? ` · referência ${formatDate(point.referenceDate)}`
          : "";
        return `${amount}${point.isPartial ? " · parcial" : ""}${referenceDate}`;
      }}
    />
  );

  return (
    <>
      <p className="sr-only">
        {points
          .map((point) =>
            point.hasRecord
              ? `${formatMonth(point.month)}: ${formatCurrencyCents(point.cents)}${point.isPartial ? ", valor parcial" : ""}, referência ${formatDate(point.referenceDate)}`
              : `${formatMonth(point.month)}: sem fechamento registrado`,
          )
          .join(". ")}
        . A série mostra valores registrados, não rentabilidade.
      </p>
      <div
        className="overflow-x-auto overscroll-x-contain"
        role="region"
        tabIndex={0}
        aria-label="Evolução mensal no ano selecionado"
      >
        <ChartContainer
          config={evolutionChartConfig}
          className="h-52 w-full aspect-auto sm:h-60"
          style={{ minWidth: `${minimumChartWidth}px` }}
          aria-label="Gráfico da evolução do patrimônio conhecido"
        >
          {type === "area" ? (
            <AreaChart
              accessibilityLayer
              data={points}
              margin={{
                top: singleValue ? 28 : 12,
                right: 12,
                left: 8,
                bottom: 0,
              }}
            >
              <defs>
                <linearGradient
                  id={`portfolio-area-${id}`}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop
                    offset="0%"
                    stopColor="var(--primary)"
                    stopOpacity={0.3}
                  />
                  <stop
                    offset="95%"
                    stopColor="var(--primary)"
                    stopOpacity={0.02}
                  />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="month"
                tickLine={false}
                axisLine={false}
                interval={0}
                tickFormatter={formatAxisMonth}
              />
              <YAxis
                width={72}
                domain={[0, "auto"]}
                hide={singleValue}
                tickLine={false}
                axisLine={false}
                tickFormatter={compactCurrency}
              />
              <Tooltip cursor={false} content={tooltip} />
              <Area
                type="monotone"
                dataKey="value"
                stroke="var(--color-value)"
                strokeWidth={2}
                fill={`url(#portfolio-area-${id})`}
                dot={
                  sparseHistory
                    ? {
                        r: singleValue ? 6 : 4,
                        fill: "var(--color-value)",
                        stroke: "var(--background)",
                        strokeWidth: 2,
                      }
                    : false
                }
                activeDot={{ r: 5 }}
                isAnimationActive={animate}
                animationDuration={280}
                connectNulls={false}
              />
            </AreaChart>
          ) : (
            <BarChart
              accessibilityLayer
              data={points}
              margin={{ top: 12, right: 12, left: 8, bottom: 0 }}
            >
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="month"
                tickLine={false}
                axisLine={false}
                interval={0}
                tickFormatter={formatAxisMonth}
              />
              <YAxis
                width={72}
                domain={[0, "auto"]}
                tickLine={false}
                axisLine={false}
                tickFormatter={compactCurrency}
              />
              <Tooltip cursor={false} content={tooltip} />
              <Bar
                dataKey="value"
                fill="var(--color-value)"
                radius={4}
                isAnimationActive={animate}
                animationDuration={280}
              />
            </BarChart>
          )}
        </ChartContainer>
      </div>
    </>
  );
}

function compactCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

function partialExplanation(review: MonthlyPortfolioReviewData) {
  if (review.untrackedManualPositionCount > 0)
    return "Histórico manual incompleto.";
  if (
    (review.current && review.current.unvaluedPositionCount > 0) ||
    (review.previous && review.previous.unvaluedPositionCount > 0)
  ) {
    return "Algumas posições estão sem valor.";
  }
  if (review.dateAlignment === "unavailable") {
    return "Data da conversão não informada.";
  }
  if (
    review.dateAlignment === "outdated" ||
    review.dateAlignment === "different_dates"
  ) {
    return "Datas de avaliação diferentes.";
  }
  if (review.compositionCoverage === "changed")
    return "A carteira mudou entre os períodos.";
  if (review.compositionCoverage === "unknown")
    return "Cobertura da carteira não confirmada.";
  if (review.gapMonths > 0) return "Há meses sem fechamento.";
  if (review.valuationMethodCoverage === "changed")
    return "O método de avaliação mudou.";
  if (review.valuationMethodCoverage === "unknown")
    return "Não foi possível confirmar o método de avaliação.";
  return "Comparação parcial.";
}

function partialDetails(review: MonthlyPortfolioReviewData) {
  const details: string[] = [];
  if (review.untrackedManualPositionCount > 0)
    details.push(
      "Há posições manuais que não foram acompanhadas em todos os fechamentos.",
    );
  if (
    (review.current && review.current.unvaluedPositionCount > 0) ||
    (review.previous && review.previous.unvaluedPositionCount > 0)
  )
    details.push(
      "Um ou mais fechamentos incluem posições sem valor conhecido.",
    );
  if (review.dateAlignment === "unavailable")
    details.push("Falta a data usada para converter valores em outra moeda.");
  else if (
    review.dateAlignment === "outdated" ||
    review.dateAlignment === "different_dates"
  )
    details.push(
      "Os valores comparados usam datas de avaliação diferentes ou desatualizadas.",
    );
  if (review.compositionCoverage === "changed")
    details.push("A composição da carteira mudou entre os fechamentos.");
  else if (review.compositionCoverage === "unknown")
    details.push("Não foi possível confirmar a composição da carteira.");
  if (review.gapMonths > 0)
    details.push("Há meses sem fechamento no intervalo exibido.");
  if (review.valuationMethodCoverage === "changed")
    details.push("O método de avaliação mudou entre os fechamentos.");
  else if (review.valuationMethodCoverage === "unknown")
    details.push("Não foi possível confirmar o método de avaliação.");
  return details.length ? details : [partialExplanation(review)];
}

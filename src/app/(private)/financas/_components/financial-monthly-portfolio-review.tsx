"use client";

import Link from "next/link";
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  Minus,
  RefreshCw,
} from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { useMonthlyPortfolioReview } from "@/lib/queries/portfolio";
import type { MonthlyPortfolioReview } from "@/backend/services/monthly-portfolio-review";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrencyCents } from "@/lib/portfolio-money";

const unavailableMessage = "Não foi possível carregar a revisão da carteira.";

function formatMonth(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, monthNumber - 1, 1)));
}

function formatDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function KnownValue({ value }: { value: string | null }) {
  return (
    <span className="font-semibold tabular-nums [overflow-wrap:anywhere]">
      {formatCurrencyCents(value)}
    </span>
  );
}

function ObservedDifference({ value }: { value: string }) {
  const difference = BigInt(value);
  const Icon =
    difference > 0n ? ArrowUpRight : difference < 0n ? ArrowDownRight : Minus;

  return (
    <span
      role="img"
      aria-label={`Diferença patrimonial observada: ${formatCurrencyCents(value)}`}
      className="inline-flex max-w-full items-start gap-1.5 font-semibold tabular-nums"
    >
      <Icon aria-hidden="true" className="mt-1.5 size-5 shrink-0" />
      <span className="min-w-0 [overflow-wrap:anywhere]">
        {formatCurrencyCents(value)}
      </span>
    </span>
  );
}

function PortfolioPeriodSummary({
  review,
}: {
  review: MonthlyPortfolioReview;
}) {
  const current = review.current;
  if (!current) return null;

  return (
    <div className="space-y-3">
      <dl className="grid gap-2 sm:grid-cols-2">
        <div className="min-w-0 space-y-1 rounded-lg border bg-muted/25 p-3 sm:p-4">
          <dt className="text-sm text-muted-foreground">
            Patrimônio conhecido
          </dt>
          <dd className="text-2xl leading-tight sm:text-3xl">
            <KnownValue value={current.knownValueCents} />
          </dd>
          <dd className="text-xs text-muted-foreground">
            <time dateTime={current.referenceDate}>
              {formatDate(current.referenceDate)}
            </time>
          </dd>
        </div>
        {review.observedChangeCents !== null && review.previous && (
          <div className="min-w-0 space-y-1 rounded-lg border bg-muted/25 p-3 sm:p-4">
            <dt className="text-sm text-muted-foreground">
              Diferença patrimonial observada
            </dt>
            <dd className="text-2xl leading-tight sm:text-3xl">
              <ObservedDifference value={review.observedChangeCents} />
            </dd>
            <dd className="flex flex-wrap gap-x-1 text-xs text-muted-foreground">
              <time dateTime={review.previous.referenceDate}>
                {formatDate(review.previous.referenceDate)}
              </time>
              <span>a</span>
              <time dateTime={current.referenceDate}>
                {formatDate(current.referenceDate)}
              </time>
              <span>· Não é rendimento</span>
            </dd>
          </div>
        )}
      </dl>
      {review.status === "partial" && (
        <p role="status" className="text-sm text-status-warning">
          Comparação parcial: os períodos podem não ser equivalentes.
        </p>
      )}
      {review.status === "insufficient_values" && (
        <p role="status" className="text-sm text-muted-foreground">
          Os valores conhecidos de um dos períodos não bastam para calcular a
          diferença.
        </p>
      )}
      <details className="group rounded-md text-sm">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
          <ChevronDown
            aria-hidden="true"
            className="size-4 shrink-0 group-open:rotate-180"
          />
          Fontes, cobertura e cálculo
        </summary>
        <div className="space-y-2 pb-2 text-xs leading-relaxed text-muted-foreground">
          <p>
            Fontes:{" "}
            {current.sources.length > 0
              ? current.sources.join(", ")
              : "não informadas"}
            . {current.valuedPositionCount} de {current.positionCount} posições
            com valor conhecido.
          </p>
          {review.status === "partial" && review.previous && (
            <p>
              Datas, composição ou valores conhecidos podem não ser equivalentes
              entre os períodos. No período anterior,{" "}
              {review.previous.valuedPositionCount} de{" "}
              {review.previous.positionCount} posições tinham valor conhecido.
            </p>
          )}
          {review.observedChangeCents !== null && (
            <p>
              A diferença patrimonial observada não separa aportes de
              rendimentos. {review.flowSeparation.explanation}
            </p>
          )}
        </div>
      </details>
    </div>
  );
}

function PortfolioReviewContent({
  month,
  review,
}: {
  month: string;
  review: MonthlyPortfolioReview;
}) {
  switch (review.status) {
    case "no_history":
      return (
        <p role="status" className="text-sm text-muted-foreground">
          Ainda não há retratos mensais da carteira para consultar.
        </p>
      );
    case "missing_snapshot":
      return (
        <p role="status" className="text-sm text-muted-foreground">
          Não há retrato da carteira registrado em {formatMonth(month)}.
        </p>
      );
    case "no_previous_close":
      return (
        <div className="space-y-2">
          <PortfolioPeriodSummary review={review} />
          <p role="status" className="text-sm text-muted-foreground">
            Este é o primeiro retrato disponível; ainda não há um mês anterior
            para comparar.
          </p>
        </div>
      );
    case "insufficient_values":
      if (!review.current) {
        return (
          <div className="space-y-2">
            <p className="font-semibold tabular-nums">—</p>
            <p role="status" className="text-sm text-muted-foreground">
              Os valores disponíveis não bastam para calcular a diferença.
            </p>
          </div>
        );
      }
      return <PortfolioPeriodSummary review={review} />;
    case "ready":
    case "partial":
      return <PortfolioPeriodSummary review={review} />;
  }
}

export function FinancialMonthlyPortfolioReview({
  month,
  loadingOverview = false,
}: {
  month: string;
  loadingOverview?: boolean;
}) {
  const query = useMonthlyPortfolioReview(month, !loadingOverview);
  const loading = loadingOverview || query.isPending;
  const errorMessage =
    query.error instanceof ApiError ? query.error.message : unavailableMessage;

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-2 space-y-0">
        <CardTitle className="text-lg">Evolução da carteira</CardTitle>
        <Button asChild variant="outline" className="min-h-11 shrink-0">
          <Link href="/carteira">Ver carteira</Link>
        </Button>
      </CardHeader>
      <CardContent>
        {loading && (
          <div
            role="status"
            aria-label="Carregando revisão mensal da carteira"
            aria-busy="true"
            className="space-y-2"
          >
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-12 w-full" />
          </div>
        )}
        {!loading && query.isError && (
          <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p role="alert" className="text-sm text-destructive">
              {errorMessage}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
            >
              <RefreshCw aria-hidden="true" className="size-4" />
              Tentar novamente
            </Button>
          </div>
        )}
        {!loading && !query.isError && query.data && (
          <PortfolioReviewContent month={month} review={query.data} />
        )}
        {!loading && !query.isError && !query.data && (
          <p role="status" className="text-sm text-muted-foreground">
            Não há retratos mensais da carteira disponíveis para este mês.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

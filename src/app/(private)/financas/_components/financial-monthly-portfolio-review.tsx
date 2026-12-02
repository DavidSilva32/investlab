"use client";

import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Minus, RefreshCw } from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { useMonthlyPortfolioReview } from "@/lib/queries/portfolio";
import type { MonthlyPortfolioReview } from "@/backend/services/monthly-portfolio-review";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
    <span className="font-semibold tabular-nums">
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
      className="inline-flex items-center gap-1 font-semibold tabular-nums"
    >
      <Icon aria-hidden="true" className="size-4" />
      {formatCurrencyCents(value)}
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
      <dl className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1 rounded-lg border bg-muted/20 p-3">
          <dt className="text-sm text-muted-foreground">
            Patrimônio conhecido em {formatDate(current.referenceDate)}
          </dt>
          <dd>
            <KnownValue value={current.knownValueCents} />
          </dd>
        </div>
        {review.observedChangeCents !== null && review.previous && (
          <div className="space-y-1 rounded-lg border bg-muted/20 p-3">
            <dt className="text-sm text-muted-foreground">
              Diferença observada desde{" "}
              {formatDate(review.previous.referenceDate)}
            </dt>
            <dd>
              <ObservedDifference value={review.observedChangeCents} />
            </dd>
          </div>
        )}
      </dl>
      {review.status === "partial" && (
        <p role="status" className="text-sm text-status-warning">
          Comparação parcial: as datas, a composição ou os valores conhecidos
          podem não ser equivalentes entre os períodos.
        </p>
      )}
      {review.status === "insufficient_values" && (
        <p role="status" className="text-sm text-muted-foreground">
          Os valores conhecidos de um dos períodos não bastam para calcular a
          diferença.
        </p>
      )}
      {review.observedChangeCents !== null && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          A diferença patrimonial observada não separa aportes de rendimentos.{" "}
          {review.flowSeparation.explanation}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Fontes:{" "}
        {current.sources.length > 0
          ? current.sources.join(", ")
          : "não informadas"}
        . {current.valuedPositionCount} de {current.positionCount} posições com
        valor conhecido.
      </p>
      {review.status === "partial" && review.previous && (
        <p className="text-xs text-muted-foreground">
          No período anterior, {review.previous.valuedPositionCount} de{" "}
          {review.previous.positionCount} posições tinham valor conhecido.
        </p>
      )}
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

export function FinancialMonthlyPortfolioReview({ month }: { month: string }) {
  const query = useMonthlyPortfolioReview(month);
  const errorMessage =
    query.error instanceof ApiError ? query.error.message : unavailableMessage;

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="text-lg">Evolução da carteira</CardTitle>
          <CardDescription className="mt-1 capitalize">
            Retratos disponíveis para {formatMonth(month)}.
          </CardDescription>
        </div>
        <Button asChild variant="outline" className="w-full sm:w-auto">
          <Link href="/carteira">Ver carteira</Link>
        </Button>
      </CardHeader>
      <CardContent>
        {query.isPending && (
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
        {query.isError && (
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
        {!query.isPending && !query.isError && query.data && (
          <PortfolioReviewContent month={month} review={query.data} />
        )}
        {!query.isPending && !query.isError && !query.data && (
          <p role="status" className="text-sm text-muted-foreground">
            Não há retratos mensais da carteira disponíveis para este mês.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

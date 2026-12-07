import type { ReactNode } from "react";
import { decimalToCents, formatCurrencyCents } from "@/lib/portfolio-money";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

type CategoryAmount = {
  categoryId: string;
  categoryName: string;
  amount: string;
};

const monthFormatter = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function displayMonth(value: string) {
  return monthFormatter.format(new Date(`${value}-01T00:00:00Z`));
}

const dateFormatter = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" });

const displayAmount = (value: string | null) =>
  value === null ? "Sem registro" : formatCurrencyCents(decimalToCents(value));

const magnitude = (value: bigint) => (value < 0n ? -value : value);

export function FinancialMonthlyClose({
  month,
  monthInProgress,
  summary,
  expenses,
  previous,
  lastRegisteredOn = null,
  hasReviewItems = false,
  declaredStatementPeriods = [],
  updateAction,
  reviewActions,
}: {
  month: string;
  monthInProgress: boolean;
  summary?: {
    realizedIncome: string | null;
    realizedExpenses: string | null;
    recordedBalance: string | null;
    expectedIncome: string | null;
    expectedExpenses: string | null;
    expectedBalance: string | null;
  };
  expenses: CategoryAmount[];
  previous?: { month: string; expenses: CategoryAmount[] };
  lastRegisteredOn?: string | null;
  hasReviewItems?: boolean;
  declaredStatementPeriods?: Array<{ start: string; end: string }>;
  updateAction?: ReactNode;
  reviewActions?: ReactNode;
}) {
  const renderActual = (amount: string | null | undefined) =>
    summary ? (
      displayAmount(amount ?? null)
    ) : (
      <Skeleton aria-hidden="true" className="h-[1lh] w-20 max-w-full" />
    );
  const previousAmounts = new Map(
    previous?.expenses.map((row) => [
      row.categoryId,
      decimalToCents(row.amount),
    ]),
  );
  const changes = expenses
    .flatMap((row) => {
      const current = decimalToCents(row.amount);
      const prior = previousAmounts.get(row.categoryId);
      if (current === null || prior == null) return [];
      const delta = current - prior;
      return delta === 0n ? [] : [{ ...row, delta }];
    })
    .sort((left, right) =>
      magnitude(right.delta) > magnitude(left.delta)
        ? 1
        : magnitude(right.delta) < magnitude(left.delta)
          ? -1
          : left.categoryName.localeCompare(right.categoryName, "pt-BR"),
    )
    .slice(0, 3);

  return (
    <Card>
      <CardContent className="space-y-3 p-4 sm:p-5">
        <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="font-semibold">Fechamento do mês</h2>
          <p className="text-xs text-muted-foreground">
            {displayMonth(month)} ·{" "}
            {monthInProgress ? "Resumo parcial" : "Resumo dos registros"}
          </p>
        </header>
        {updateAction}
        <section
          aria-label="Realizado"
          className="space-y-1"
          aria-busy={!summary}
        >
          <h3 className="text-sm font-medium">Realizado</h3>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="min-w-0">
              <dt className="mobile-key-detail">Entradas</dt>
              <dd className="break-words font-medium tabular-nums">
                {renderActual(summary?.realizedIncome)}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="mobile-key-detail">Saídas</dt>
              <dd className="break-words font-medium tabular-nums">
                {renderActual(summary?.realizedExpenses)}
              </dd>
            </div>
            <div className="col-span-2 min-w-0 border-t pt-2 sm:col-span-1 sm:border-l sm:border-t-0 sm:pl-3 sm:pt-0">
              <dt className="mobile-key-detail">Saldo</dt>
              <dd className="break-words text-xl font-semibold tabular-nums">
                {renderActual(summary?.recordedBalance)}
              </dd>
            </div>
          </dl>
        </section>
        <Collapsible className="border-t pt-1">
          <CollapsibleTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              className="group min-h-11 w-full justify-between px-2 text-left text-sm font-medium"
              disabled={!summary}
            >
              Detalhes da conferência
              <ChevronDown
                aria-hidden="true"
                className="transition-transform group-data-[state=open]:rotate-180"
              />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-4 space-y-4 text-sm">
            {reviewActions}
            <section
              aria-label="Conferência do mês"
              className="space-y-2 rounded-lg border p-3"
            >
              {hasReviewItems ? (
                <a
                  href="#pendencias-de-conferencia"
                  className="inline-flex min-h-10 items-center font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Ver pendências de conferência
                </a>
              ) : null}
              {lastRegisteredOn ? (
                <p className="flex flex-wrap items-baseline justify-between gap-x-2">
                  <span>Último lançamento</span>
                  <time dateTime={lastRegisteredOn} className="font-medium">
                    {dateFormatter.format(
                      new Date(`${lastRegisteredOn}T00:00:00Z`),
                    )}
                  </time>
                </p>
              ) : (
                <p>Sem lançamentos datados neste mês.</p>
              )}
              {declaredStatementPeriods.length ? (
                <div className="text-muted-foreground">
                  <p className="font-medium text-foreground">
                    Período informado
                  </p>
                  <ul className="space-y-1">
                    {declaredStatementPeriods.map(({ start, end }) => (
                      <li key={`${start}:${end}`}>
                        <time dateTime={start}>
                          {dateFormatter.format(new Date(`${start}T00:00:00Z`))}
                        </time>
                        {" a "}
                        <time dateTime={end}>
                          {dateFormatter.format(new Date(`${end}T00:00:00Z`))}
                        </time>
                      </li>
                    ))}
                  </ul>
                  <p>Informado no extrato, não conferido.</p>
                </div>
              ) : (
                <p className="text-muted-foreground">
                  Período do extrato não confirmado.
                </p>
              )}
            </section>
            <section className="min-w-0 rounded-lg border bg-muted/20 p-3">
              <h3 className="font-medium">Previsão registrada</h3>
              <dl className="mt-2 space-y-1.5">
                {[
                  ["Entradas", summary?.expectedIncome ?? null],
                  ["Saídas", summary?.expectedExpenses ?? null],
                  ["Diferença", summary?.expectedBalance ?? null],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    className="flex flex-wrap items-baseline justify-between gap-x-2"
                  >
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="font-medium tabular-nums">
                      {displayAmount(value)}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
            <section className="border-t pt-3">
              <h3 className="font-medium">O que mudou nas despesas</h3>
              {previous && (
                <p className="mb-2 text-xs text-muted-foreground">
                  Comparação com {displayMonth(previous.month)}.
                </p>
              )}
              {changes.length > 0 ? (
                <ul className="mt-2 space-y-2">
                  {changes.map(({ categoryId, categoryName, delta }) => (
                    <li
                      key={categoryId}
                      className="flex flex-wrap justify-between gap-x-2"
                    >
                      <span>{categoryName}</span>
                      <span className="tabular-nums">
                        {formatCurrencyCents(magnitude(delta))} a
                        {delta > 0n ? " mais" : " menos"}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">
                  Nenhuma diferença identificada nas categorias comparáveis.
                </p>
              )}
            </section>
          </CollapsibleContent>
        </Collapsible>
      </CardContent>
    </Card>
  );
}

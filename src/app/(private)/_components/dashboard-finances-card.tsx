"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  RefreshCw,
} from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-keys";
import { newFinancialEntryHref } from "@/lib/financial-entry-navigation";
import { cn, formatCurrency } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdminSupportView } from "@/components/app-shell";

type FinanceSummary = {
  history?: {
    months: Array<{ expectedRecordCount: number; actualRecordCount: number }>;
  };
  summary: {
    expectedIncome: string | null;
    realizedIncome: string | null;
    expectedExpenses: string | null;
    realizedExpenses: string | null;
    expectedBalance: string | null;
    recordedBalance: string | null;
    completeness: "recorded_only" | "no_data";
  };
};

function formatAmount(value: string | null) {
  return value === null ? "Sem registro" : formatCurrency(Number(value));
}

function MonthlyResult({ amount }: { amount: string | null }) {
  const result = amount === null ? null : Number(amount);
  const status =
    result === null
      ? null
      : result < 0
        ? { label: "Negativo", tone: "text-status-danger" }
        : result > 0
          ? { label: "Positivo", tone: "text-status-success" }
          : { label: "Zerado", tone: "text-muted-foreground" };

  return (
    <div className="col-span-2 min-w-0 rounded-xl border border-primary/20 bg-primary/5 px-3 py-3 sm:col-span-1">
      <dt className="text-xs font-medium text-muted-foreground">
        Resultado do mês
      </dt>
      <dd
        className={cn(
          "mt-0.5 break-words text-2xl leading-tight font-semibold tracking-tight tabular-nums sm:text-[1.7rem]",
          status?.tone ?? "text-muted-foreground",
        )}
      >
        {formatAmount(amount)}
      </dd>
      <dd className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs text-muted-foreground">
        {status && (
          <span className={cn("font-medium", status.tone)}>{status.label}</span>
        )}
        <span>Não é saldo do banco.</span>
      </dd>
    </div>
  );
}

function MonthlyFlow({
  amount,
  direction,
}: {
  amount: string | null;
  direction: "in" | "out";
}) {
  const incoming = direction === "in";
  const Icon = incoming ? ArrowDownLeft : ArrowUpRight;
  return (
    <div className="min-w-0 rounded-xl border border-border bg-card px-3 py-2.5 sm:px-3 sm:py-3">
      <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <span
          className={cn(
            "flex size-5 shrink-0 items-center justify-center rounded-md",
            amount === null
              ? "bg-muted text-muted-foreground"
              : incoming
                ? "bg-status-success/10 text-status-success"
                : "bg-status-danger/10 text-status-danger",
          )}
        >
          <Icon aria-hidden="true" className="size-3.5" />
        </span>
        {incoming ? "Já entrou" : "Já saiu"}
      </dt>
      <dd
        className={cn(
          "mt-1 break-words text-base leading-tight font-semibold tabular-nums",
          amount === null && "text-muted-foreground",
        )}
      >
        {formatAmount(amount)}
      </dd>
    </div>
  );
}

export function useDashboardFinanceOverview() {
  const dateParts = new Intl.DateTimeFormat("en", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts();
  const month = `${dateParts.find((part) => part.type === "year")?.value}-${dateParts.find((part) => part.type === "month")?.value}`;
  return useQuery({
    queryKey: queryKeys.finances.overview(month),
    queryFn: () =>
      apiRequest<FinanceSummary>(
        `/api/finance-overview?month=${month}`,
        undefined,
        "Não foi possível carregar o resumo financeiro.",
      ),
  });
}

export function DashboardFinancesCard({
  query,
  offerFirstEntry = false,
}: {
  query: ReturnType<typeof useDashboardFinanceOverview>;
  offerFirstEntry?: boolean;
}) {
  const supportView = useAdminSupportView();
  const data = query.data;
  const showFirstEntry =
    offerFirstEntry &&
    supportView === false &&
    query.isSuccess &&
    data?.summary.completeness === "no_data";
  return (
    <Card className="overflow-hidden border-primary/20 bg-gradient-to-br from-primary/5 via-card to-card">
      <CardContent className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between lg:p-5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">Resumo do mês</h2>
            {data?.summary.completeness === "no_data" && (
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                Comece por aqui
              </span>
            )}
          </div>
          {query.isPending ? (
            <div className="mt-3 flex gap-3" role="status">
              <span className="sr-only">Carregando o resumo financeiro…</span>
              <Skeleton aria-hidden="true" className="h-12 w-24" />
              <Skeleton aria-hidden="true" className="h-12 w-24" />
            </div>
          ) : query.isError ? (
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
              <span role="alert" className="text-destructive">
                {query.error instanceof Error
                  ? query.error.message
                  : "Não foi possível carregar o resumo financeiro."}
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="h-8"
                onClick={() => void query.refetch()}
              >
                <RefreshCw aria-hidden="true" className="mr-1 size-3.5" />
                Tentar novamente
              </Button>
            </div>
          ) : data?.summary.completeness === "no_data" ? null : (
            <div className="mt-3 space-y-3">
              <dl className="grid grid-cols-2 gap-2 sm:grid-cols-[1.35fr_1fr_1fr]">
                <MonthlyResult amount={data?.summary.recordedBalance ?? null} />
                <MonthlyFlow
                  direction="in"
                  amount={data?.summary.realizedIncome ?? null}
                />
                <MonthlyFlow
                  direction="out"
                  amount={data?.summary.realizedExpenses ?? null}
                />
              </dl>
              {data &&
                [
                  data.summary.expectedIncome,
                  data.summary.expectedExpenses,
                  data.summary.expectedBalance,
                ].some((value) => value !== null) && (
                  <Collapsible>
                    <CollapsibleTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        className="group -ml-2 min-h-10 px-2 text-sm"
                      >
                        Ver previsão
                        <ChevronDown
                          aria-hidden="true"
                          className="size-4 group-data-[state=open]:rotate-180"
                        />
                      </Button>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <dl className="grid grid-cols-2 gap-3 rounded-lg bg-muted/60 p-3 text-sm sm:grid-cols-3">
                        <div>
                          <dt>Entradas previstas</dt>
                          <dd className="break-words font-medium tabular-nums">
                            {formatAmount(data.summary.expectedIncome)}
                          </dd>
                        </div>
                        <div>
                          <dt>Saídas previstas</dt>
                          <dd className="break-words font-medium tabular-nums">
                            {formatAmount(data.summary.expectedExpenses)}
                          </dd>
                        </div>
                        <div>
                          <dt>Resultado previsto</dt>
                          <dd
                            className={
                              Number(data.summary.expectedBalance) < 0
                                ? "break-words font-medium tabular-nums text-status-danger"
                                : "break-words font-medium tabular-nums"
                            }
                          >
                            {formatAmount(data.summary.expectedBalance)}
                          </dd>
                        </div>
                      </dl>
                    </CollapsibleContent>
                  </Collapsible>
                )}
            </div>
          )}
          {supportView === true && (
            <p className="mt-2 text-xs text-muted-foreground">
              Visualização de suporte: somente leitura.
            </p>
          )}
        </div>
        <Button
          asChild
          variant={showFirstEntry ? "default" : "outline"}
          className="min-h-10 shrink-0 sm:self-start lg:self-center"
        >
          <Link href={showFirstEntry ? newFinancialEntryHref : "/financas"}>
            {showFirstEntry ? "Registrar lançamento" : "Abrir Finanças"}
            <ArrowRight aria-hidden="true" className="ml-2 size-4" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}

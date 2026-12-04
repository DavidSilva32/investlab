"use client";

import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";
import type { FinancialBills } from "@/lib/financial-bills";
import { decimalToCents, formatCurrencyCents } from "@/lib/portfolio-money";
import { queryKeys } from "@/lib/query-keys";

type RecordedMonth = {
  summary: {
    realizedIncome: string | null;
    realizedExpenses: string | null;
    recordedBalance: string | null;
  };
};

const day = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeZone: "UTC",
});
const formatDay = (date: string) => day.format(new Date(date + "T00:00:00Z"));

export function StatementImportMonthSummary({ month }: { month: string }) {
  const monthQuery = useQuery({
    queryKey: queryKeys.finances.overview(month),
    queryFn: () =>
      apiRequest<RecordedMonth>(
        `/api/finance-overview?month=${month}`,
        undefined,
        "Não foi possível carregar o fluxo financeiro.",
      ),
  });
  const billsQuery = useQuery({
    queryKey: [...queryKeys.finances.all, "upcoming-bills"],
    queryFn: () =>
      apiRequest<FinancialBills>(
        "/api/financial-entries/upcoming-bills",
        undefined,
        "Não foi possível carregar as contas.",
      ),
  });
  const recorded = monthQuery.data?.summary;
  const income = decimalToCents(recorded?.realizedIncome ?? null);
  const expenses = decimalToCents(recorded?.realizedExpenses ?? null);
  const balance =
    decimalToCents(recorded?.recordedBalance ?? null) ??
    (income === null && expenses === null
      ? null
      : (income ?? 0n) - (expenses ?? 0n));
  const bills = billsQuery.data;
  const count = bills
    ? new Set(
        [...bills.overdue, ...bills.upcoming]
          .filter((bill) => bill.dueDate.slice(0, 7) === month)
          .map(({ source, id, dueDate }) => `${source}:${id}:${dueDate}`),
      ).size
    : null;
  const withinWindow = bills
    ? bills.overdueSince.slice(0, 7) <= month &&
      month <= bills.through.slice(0, 7)
    : false;

  return (
    <dl className="space-y-3 text-sm">
      <div>
        <dt className="text-muted-foreground">Saldo do que você registrou</dt>
        <dd className="text-xl font-semibold tabular-nums">
          {monthQuery.isFetching
            ? "Atualizando…"
            : monthQuery.isError
              ? "Não carregou"
              : balance === null
                ? "Sem lançamentos realizados"
                : formatCurrencyCents(balance)}
        </dd>
        {!monthQuery.isFetching &&
          !monthQuery.isError &&
          balance !== null &&
          (income === null || expenses === null) && (
            <dd className="text-xs text-muted-foreground">
              {income === null
                ? "Só há saídas registradas."
                : "Só há entradas registradas."}
            </dd>
          )}
      </div>
      <div className="border-t pt-3">
        <dt className="text-muted-foreground">Contas a pagar</dt>
        <dd className="font-medium">
          {billsQuery.isFetching
            ? "Carregando…"
            : billsQuery.isError
              ? "Não carregou"
              : !withinWindow
                ? "Fora da janela de contas"
                : count === 0
                  ? "Nenhuma na janela"
                  : count === 1
                    ? "1 conta na janela"
                    : `${count} contas na janela`}
        </dd>
        {bills && !billsQuery.isFetching && !billsQuery.isError && (
          <dd className="text-xs text-muted-foreground">
            {formatDay(bills.overdueSince)} a {formatDay(bills.through)}
          </dd>
        )}
      </div>
    </dl>
  );
}

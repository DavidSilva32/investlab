"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  CalendarClock,
  ChevronDown,
  CircleAlert,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Card, CardContent } from "@/components/ui/card";
import { apiRequest } from "@/lib/api-client";
import {
  financialBillHref,
  type FinancialBill,
  type FinancialBills,
} from "@/lib/financial-bills";
import { decimalToCents, formatCurrencyCents } from "@/lib/portfolio-money";
import { queryKeys } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";

const dayLabel = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeZone: "UTC",
});
const formatDate = (date: string) =>
  dayLabel.format(new Date(`${date}T00:00:00Z`));
const previewCount = 3;

function BillRows({ bills }: { bills: FinancialBill[] }) {
  return (
    <ul className="divide-y divide-border/60">
      {bills.map((bill) => (
        <li key={`${bill.source}:${bill.id}:${bill.dueDate}`}>
          <Link
            href={financialBillHref(bill)}
            className="flex min-h-12 items-center gap-2 rounded px-1 py-2 text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"
          >
            <span className="min-w-0 flex-1">
              <span className="block break-words font-medium">
                {bill.description}
              </span>
              <span className="text-xs text-muted-foreground">
                Vencimento: {formatDate(bill.dueDate)}
                {bill.source === "recurrence" ? " · Recorrência prevista" : ""}
              </span>
            </span>
            <span className="shrink-0 text-right tabular-nums">
              {bill.amount === null
                ? "Sem valor"
                : formatCurrencyCents(decimalToCents(bill.amount))}
            </span>
            <ArrowRight
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground"
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function BillMetric({
  title,
  bills,
  overdue,
  limit,
  heading = false,
}: {
  title: string;
  bills: FinancialBill[];
  overdue: boolean;
  limit: string;
  heading?: boolean;
}) {
  const amounts = bills.map((bill) => decimalToCents(bill.amount));
  const known = amounts.filter((amount) => amount !== null);
  const missing = amounts.length - known.length;
  const total = known.reduce((sum, amount) => sum + amount, 0n);
  const isOverdue = overdue && bills.length > 0;
  const hasPredictions = bills.some((bill) => bill.source === "recurrence");
  const Icon = overdue ? CircleAlert : CalendarClock;
  const Title = heading ? "h3" : "span";
  return (
    <div
      className={cn(
        "min-w-0 rounded-xl border bg-muted/25 px-3 py-2.5",
        isOverdue && "border-status-danger/30 bg-status-danger/5",
      )}
    >
      <Title className="flex items-center gap-2 text-sm font-semibold">
        <Icon
          aria-hidden="true"
          className={cn(
            "size-4 shrink-0",
            isOverdue ? "text-status-danger" : "text-primary",
          )}
        />
        {title}
      </Title>
      <p className="mt-1 break-words text-xl leading-tight font-semibold tabular-nums">
        {bills.length === 0
          ? "Nenhuma conta"
          : known.length === 0
            ? "Sem valor informado"
            : formatCurrencyCents(total)}
      </p>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {bills.length > 0 && (
          <>
            {bills.length} {bills.length === 1 ? "conta" : "contas"} ·{" "}
          </>
        )}
        {overdue ? "Desde" : "Até"} {formatDate(limit)}
      </p>
      {hasPredictions && (
        <p className="mt-0.5 text-xs text-muted-foreground">
          Inclui recorrências previstas
        </p>
      )}
      {missing > 0 && known.length > 0 && (
        <p className="mt-0.5 text-xs text-muted-foreground">
          Subtotal informado · {missing} sem valor
        </p>
      )}
    </div>
  );
}

function BillGroup({
  title,
  bills,
  wide,
  overdue,
  limit,
}: {
  title: string;
  bills: FinancialBill[];
  wide: boolean;
  overdue: boolean;
  limit: string;
}) {
  if (!bills.length) return null;
  const hiddenCount = bills.length - previewCount;
  const twoColumns = wide && hiddenCount > 0;
  return (
    <Collapsible
      className={
        twoColumns
          ? "min-w-0 xl:grid xl:grid-cols-2 xl:items-start xl:gap-x-6"
          : "min-w-0"
      }
    >
      <div className={cn("mb-1.5", twoColumns && "xl:col-span-2")}>
        <BillMetric
          title={title}
          bills={bills}
          overdue={overdue}
          limit={limit}
          heading
        />
      </div>
      <BillRows bills={bills.slice(0, previewCount)} />
      {hiddenCount > 0 && (
        <>
          <CollapsibleTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              className="group -ml-2 mt-1 min-h-11 gap-2 px-2 text-primary xl:hidden"
            >
              Ver mais ({hiddenCount})
              <ChevronDown
                aria-hidden="true"
                className="size-4 group-data-[state=open]:rotate-180"
              />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent
            forceMount
            className="data-[state=closed]:hidden xl:data-[state=closed]:block"
          >
            <BillRows bills={bills.slice(previewCount)} />
          </CollapsibleContent>
        </>
      )}
    </Collapsible>
  );
}

function BillCounts({
  overdue,
  upcoming,
  overdueSince,
  through,
}: FinancialBills) {
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <BillMetric
          title="Vencidas"
          bills={overdue}
          overdue
          limit={overdueSince}
        />
        <BillMetric
          title="Hoje e próximos 7 dias"
          bills={upcoming}
          overdue={false}
          limit={through}
        />
      </div>
      <Button asChild size="sm" variant="outline" className="min-h-11">
        <Link href="/financas#contas-a-pagar">
          Ver contas a pagar{" "}
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </Button>
    </>
  );
}

export function DashboardBillsCard({
  variant = "details",
}: { variant?: "summary" | "details" } = {}) {
  const bills = useQuery({
    queryKey: [...queryKeys.finances.all, "upcoming-bills"],
    queryFn: () =>
      apiRequest<FinancialBills>(
        "/api/financial-entries/upcoming-bills",
        undefined,
        "Não foi possível carregar as contas.",
      ),
  });

  const detailAnchor =
    variant === "details"
      ? { id: "contas-a-pagar", tabIndex: -1, className: "scroll-mt-24" }
      : {};

  return (
    <section aria-labelledby="dashboard-bills-title" {...detailAnchor}>
      <Card className="border-primary/20 bg-gradient-to-br from-primary/5 via-card to-card">
        <CardContent className="space-y-3 p-4 sm:p-5">
          <h2
            id="dashboard-bills-title"
            className="flex items-center gap-2 font-semibold"
          >
            <CalendarClock aria-hidden="true" className="size-5 text-primary" />
            Contas a pagar
          </h2>
          {bills.isPending ? (
            <div role="status" className="grid grid-cols-2 gap-2">
              <span className="sr-only">Carregando contas…</span>
              <Skeleton aria-hidden="true" className="h-16" />
              <Skeleton aria-hidden="true" className="h-16" />
            </div>
          ) : bills.isError ? (
            <div className="flex flex-wrap items-center gap-2">
              <p role="alert" className="text-sm text-destructive">
                Não foi possível carregar as contas.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11"
                onClick={() => void bills.refetch()}
              >
                Tentar novamente
              </Button>
            </div>
          ) : (
            <>
              {!bills.data.overdue.length && !bills.data.upcoming.length ? (
                <p className="text-sm text-muted-foreground">
                  Nenhuma conta pendente nesse período.
                </p>
              ) : variant === "summary" ? (
                <BillCounts {...bills.data} />
              ) : (
                <div
                  className={
                    bills.data.overdue.length && bills.data.upcoming.length
                      ? "grid gap-4 md:grid-cols-2"
                      : "grid gap-4"
                  }
                >
                  <BillGroup
                    title="Vencidas"
                    bills={bills.data.overdue}
                    wide={!bills.data.upcoming.length}
                    overdue
                    limit={bills.data.overdueSince}
                  />
                  <BillGroup
                    title="Hoje e próximos 7 dias"
                    bills={bills.data.upcoming}
                    wide={!bills.data.overdue.length}
                    overdue={false}
                    limit={bills.data.through}
                  />
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

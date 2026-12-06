"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CalendarClock, ChevronDown } from "lucide-react";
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
import { queryKeys } from "@/lib/query-keys";
import { formatCurrency } from "@/lib/utils";

const dayLabel = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeZone: "UTC",
});
const formatDate = (date: string) =>
  dayLabel.format(new Date(`${date}T00:00:00Z`));
const previewCount = 3;

function BillRows({ bills }: { bills: FinancialBill[] }) {
  return (
    <ul className="divide-y">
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
                {formatDate(bill.dueDate)}
                {bill.source === "recurrence" ? " · Recorrência prevista" : ""}
              </span>
            </span>
            <span className="shrink-0 text-right tabular-nums">
              {bill.amount === null
                ? "Sem valor"
                : formatCurrency(Number(bill.amount))}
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

function BillGroup({
  title,
  bills,
  wide,
}: {
  title: string;
  bills: FinancialBill[];
  wide: boolean;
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
      <h3
        className={
          twoColumns
            ? "text-sm font-semibold xl:col-span-2"
            : "text-sm font-semibold"
        }
      >
        {title}
      </h3>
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

function BillCounts({ overdue, upcoming }: FinancialBills) {
  return (
    <>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
        <div className="min-w-0">
          <dt className="text-xs text-muted-foreground">Vencidas</dt>
          <dd className="text-lg font-semibold tabular-nums">
            {overdue.length}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-muted-foreground">
            Hoje e próximos 7 dias
          </dt>
          <dd className="text-lg font-semibold tabular-nums">
            {upcoming.length}
          </dd>
        </div>
      </dl>
      <Link
        href="/financas#contas-a-pagar"
        className="inline-flex min-h-11 items-center gap-2 rounded px-1 text-sm font-medium text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary"
      >
        Ver contas a pagar <ArrowRight aria-hidden="true" className="size-4" />
      </Link>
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
      <Card>
        <CardContent className="space-y-3 p-4 sm:p-5">
          <h2
            id="dashboard-bills-title"
            className="flex items-center gap-2 font-semibold"
          >
            <CalendarClock aria-hidden="true" className="size-5 text-primary" />
            Contas a pagar
          </h2>
          {bills.isPending ? (
            <p role="status" className="text-sm text-muted-foreground">
              Carregando contas…
            </p>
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
              {variant === "details" && (
                <p className="text-xs text-muted-foreground">
                  Vencidas desde {formatDate(bills.data.overdueSince)} · A
                  vencer até {formatDate(bills.data.through)}
                </p>
              )}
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
                  />
                  <BillGroup
                    title="Hoje e próximos 7 dias"
                    bills={bills.data.upcoming}
                    wide={!bills.data.overdue.length}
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

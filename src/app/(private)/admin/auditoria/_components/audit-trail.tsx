"use client";

import { useState } from "react";
import { useInfiniteQuery, type InfiniteData } from "@tanstack/react-query";
import { ListChecks, SlidersHorizontal } from "lucide-react";
import {
  adminAuditActionLabels,
  adminAuditActions,
  adminAuditResultLabels,
  adminSupportReasonLabels,
  type AdminAuditAction,
  type AdminAuditResult,
  type AdminSupportReason,
} from "@/backend/security/admin-audit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DatePickerField } from "@/components/ui/date-picker-field";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { apiRequest } from "@/lib/api-client";

type Event = {
  id: string;
  occurredAt: string;
  actorId: string;
  actorName: string | null;
  targetId: string | null;
  action: AdminAuditAction;
  result: AdminAuditResult;
  supportReason: AdminSupportReason | null;
};
type State = {
  events: Event[];
  nextCursor: string | null;
  retentionDays: number;
};
type Filters = { from: string; through: string; action: string; actor: string };
const empty: Filters = { from: "", through: "", action: "", actor: "" };
const timestamp = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

function person(event: Event) {
  return event.actorName ?? "Administrador removido";
}

export function AuditTrail() {
  const [filters, setFilters] = useState<Filters>(empty);
  const [actorOptions, setActorOptions] = useState<Event[]>([]);
  const [datePickerReset, setDatePickerReset] = useState(0);
  const [filterRevision, setFilterRevision] = useState(0);
  function changeFilters(next: Filters) {
    setFilters(next);
    setFilterRevision((current) => current + 1);
  }
  const invalidRange = Boolean(
    filters.from && filters.through && filters.from > filters.through,
  );
  const queryKey = ["admin", "audit", filters, filterRevision] as const;
  const events = useInfiniteQuery<
    State,
    Error,
    InfiniteData<State>,
    typeof queryKey,
    string | null
  >({
    enabled: !invalidRange,
    queryKey,
    initialPageParam: null,
    getNextPageParam: (page) => page.nextCursor,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams(
        Object.entries(filters).filter(([, value]) => Boolean(value)),
      );
      if (pageParam) params.set("cursor", pageParam);
      return apiRequest<State>(`/api/admin/audit?${params}`, {
        cache: "no-store",
      });
    },
  });

  const displayed = events.data?.pages.flatMap((page) => page.events) ?? [];
  const actors = new Map(
    [...actorOptions, ...displayed].map((event) => [
      event.actorId,
      person(event),
    ]),
  );
  function chooseActor(value: string) {
    setActorOptions([
      ...new Map(
        [...actorOptions, ...displayed].map((event) => [event.actorId, event]),
      ).values(),
    ]);
    changeFilters({ ...filters, actor: value === "ALL" ? "" : value });
  }

  return (
    <Card className="min-w-0">
      <CardContent className="@container min-w-0 space-y-4 px-3 sm:px-6">
        <section aria-labelledby="audit-filters">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-1">
            <h2
              id="audit-filters"
              className="flex items-center gap-2 text-sm font-semibold"
            >
              <SlidersHorizontal
                className="size-4 text-muted-foreground"
                aria-hidden="true"
              />
              Filtros
            </h2>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                changeFilters(empty);
                setActorOptions([]);
                setDatePickerReset((current) => current + 1);
              }}
            >
              Limpar filtros
            </Button>
          </div>
          <div className="grid min-w-0 grid-cols-1 gap-3 @min-[22rem]:grid-cols-2 @min-[48rem]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,1.25fr)]">
            <DatePickerField
              key={`from-${datePickerReset}`}
              id="audit-from"
              label="De"
              value={filters.from}
              onChange={(from) => changeFilters({ ...filters, from })}
            />
            <DatePickerField
              key={`through-${datePickerReset}`}
              id="audit-through"
              label="Até"
              value={filters.through}
              errorMessage={
                invalidRange
                  ? "Escolha uma data igual ou posterior à inicial."
                  : null
              }
              onChange={(through) => changeFilters({ ...filters, through })}
            />
            <div className="min-w-0 space-y-2">
              <Label htmlFor="audit-action">Ação</Label>
              <Select
                value={filters.action || "ALL"}
                onValueChange={(value) =>
                  changeFilters({
                    ...filters,
                    action: value === "ALL" ? "" : value,
                  })
                }
              >
                <SelectTrigger id="audit-action" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Todas as ações</SelectItem>
                  {adminAuditActions.map((action) => (
                    <SelectItem key={action} value={action}>
                      {adminAuditActionLabels[action]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor="audit-person">Pessoa</Label>
              <Select
                value={filters.actor || "ALL"}
                onValueChange={chooseActor}
              >
                <SelectTrigger id="audit-person" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Todas as pessoas</SelectItem>
                  {[...actors].map(([id, name]) => (
                    <SelectItem key={id} value={id}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </section>
        <section
          aria-label="Registros de auditoria"
          aria-busy={
            !invalidRange && (events.isPending || events.isFetchingNextPage)
          }
        >
          {!invalidRange && events.isPending ? (
            <div role="status" className="space-y-2">
              <span className="sr-only">Carregando a auditoria…</span>
              {[0, 1, 2].map((row) => (
                <div
                  key={row}
                  aria-hidden="true"
                  className="grid gap-3 rounded-lg border p-3 @min-[38rem]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]"
                >
                  <div className="space-y-2">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-3 w-1/3" />
                  </div>
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-4 w-24" />
                </div>
              ))}
            </div>
          ) : null}
          {!invalidRange && events.error ? (
            <p role="alert">{events.error.message}</p>
          ) : null}
          {!invalidRange && events.data ? (
            displayed.length === 0 ? (
              <p
                role="status"
                className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground"
              >
                Nenhuma ação encontrada neste período.
              </p>
            ) : (
              <ul aria-label="Ações administrativas" className="space-y-2">
                {displayed.map((event) => (
                  <li
                    key={event.id}
                    className="grid min-w-0 gap-2.5 rounded-lg border p-3 text-sm @min-[38rem]:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]"
                  >
                    <div className="min-w-0">
                      <p className="flex items-start gap-2 font-medium">
                        <ListChecks
                          aria-hidden="true"
                          className="mt-0.5 size-4 shrink-0 text-primary"
                        />
                        {adminAuditActionLabels[event.action]}
                      </p>
                      {event.supportReason ? (
                        <p className="max-w-prose pl-6 text-muted-foreground">
                          {adminSupportReasonLabels[event.supportReason]}
                        </p>
                      ) : null}
                    </div>
                    <div className="min-w-0 @min-[38rem]:border-l @min-[38rem]:pl-3">
                      <p className="wrap-anywhere text-muted-foreground">
                        {person(event)}
                      </p>
                      {event.targetId ? (
                        <p className="text-xs text-muted-foreground">
                          Conta: {event.targetId.slice(-8)}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 @min-[38rem]:flex-col @min-[38rem]:items-end @min-[38rem]:gap-1">
                      <Badge
                        variant={
                          event.result === "DENIED" ? "outline" : "secondary"
                        }
                      >
                        {adminAuditResultLabels[event.result]}
                      </Badge>
                      <time
                        className="text-xs text-muted-foreground"
                        dateTime={event.occurredAt}
                      >
                        {timestamp.format(new Date(event.occurredAt))}
                      </time>
                    </div>
                  </li>
                ))}
              </ul>
            )
          ) : null}
          {!invalidRange && events.hasNextPage ? (
            <Button
              type="button"
              variant="outline"
              disabled={events.isFetching}
              onClick={() =>
                void events.fetchNextPage({ cancelRefetch: false })
              }
            >
              Ver ações anteriores
            </Button>
          ) : null}
        </section>
      </CardContent>
    </Card>
  );
}

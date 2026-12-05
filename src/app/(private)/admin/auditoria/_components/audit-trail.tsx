"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ListChecks } from "lucide-react";
import {
  adminAuditActionLabels,
  adminAuditActions,
  adminAuditResultLabels,
  adminSupportReasonLabels,
  type AdminAuditAction,
  type AdminAuditResult,
  type AdminSupportReason,
} from "@/backend/security/admin-audit";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
type State = { events: Event[]; hasMore: boolean; retentionDays: number };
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
  const events = useQuery({
    queryKey: ["admin", "audit", filters],
    queryFn: () => {
      const params = new URLSearchParams(
        Object.entries(filters).filter(([, value]) => Boolean(value)),
      );
      return apiRequest<State>(`/api/admin/audit?${params}`, {
        cache: "no-store",
      });
    },
  });

  const displayed = events.data?.events ?? [];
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
    setFilters({ ...filters, actor: value === "ALL" ? "" : value });
  }

  return (
    <Card>
      <CardContent className="space-y-4 pt-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="audit-from">De</Label>
            <Input
              id="audit-from"
              type="date"
              value={filters.from}
              onChange={(e) => setFilters({ ...filters, from: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="audit-through">Até</Label>
            <Input
              id="audit-through"
              type="date"
              value={filters.through}
              onChange={(e) =>
                setFilters({ ...filters, through: e.target.value })
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="audit-action">Ação</Label>
            <Select
              value={filters.action || "ALL"}
              onValueChange={(value) =>
                setFilters({ ...filters, action: value === "ALL" ? "" : value })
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
          <div className="space-y-1.5">
            <Label htmlFor="audit-person">Pessoa</Label>
            <Select value={filters.actor || "ALL"} onValueChange={chooseActor}>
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
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setFilters(empty);
            setActorOptions([]);
          }}
        >
          Limpar filtros
        </Button>
        {events.isPending ? <p role="status">Carregando a auditoria…</p> : null}
        {events.error ? <p role="alert">{events.error.message}</p> : null}
        {events.data ? (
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
                  className="grid gap-2 rounded-lg border p-3 text-sm md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_135px]"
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
                      <p className="pl-6 text-muted-foreground">
                        {adminSupportReasonLabels[event.supportReason]}
                      </p>
                    ) : null}
                  </div>
                  <div>
                    <p className="font-medium">{person(event)}</p>
                    {event.targetId ? (
                      <p className="text-xs text-muted-foreground">
                        Conta: {event.targetId.slice(-8)}
                      </p>
                    ) : null}
                  </div>
                  <div>
                    <p>{adminAuditResultLabels[event.result]}</p>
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
        {events.data?.hasMore ? (
          <p className="text-xs text-muted-foreground">
            Mostrando as 50 ações mais recentes. Use os filtros para ver um
            período menor.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

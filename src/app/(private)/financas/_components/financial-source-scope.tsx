"use client";

import {
  ChevronDown,
  CircleCheck,
  CircleHelp,
  Clock3,
  FileX,
  LoaderCircle,
  ShieldAlert,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, apiRequest } from "@/lib/api-client";
import {
  sourceScopeKey,
  type ScopeSource,
  type OutsideSources,
  type FinancialSourceScope,
} from "@/lib/financial-source-scope";

const labels: Record<ScopeSource["status"], string> = {
  "review-recorded": "Conferência registrada neste mês",
  "statement-needs-review": "Extrato informado; falta conferir",
  "statement-missing": "Falta extrato completo deste mês",
  "card-proof-unavailable": "Sem conferência de cartão",
  unidentified: "Falta identificar a conta",
};

const statusMarks = {
  "review-recorded": {
    icon: CircleCheck,
    tone: "border-emerald-600/30 text-emerald-800 dark:text-emerald-300",
  },
  "statement-needs-review": {
    icon: Clock3,
    tone: "border-amber-600/30 text-amber-900 dark:text-amber-300",
  },
  "statement-missing": {
    icon: FileX,
    tone: "border-amber-600/30 text-amber-900 dark:text-amber-300",
  },
  "card-proof-unavailable": {
    icon: ShieldAlert,
    tone: "text-muted-foreground",
  },
  unidentified: {
    icon: CircleHelp,
    tone: "border-amber-600/30 text-amber-900 dark:text-amber-300",
  },
} as const;

export function FinancialSourceScopePanel({
  month,
  owner,
}: {
  month: string;
  owner: string;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<{
    revision: string;
    outsideSources: OutsideSources;
  }>();
  const client = useQueryClient();
  const queryKey = sourceScopeKey(owner, month);
  const scope = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      apiRequest<FinancialSourceScope>(
        `/api/finance-review/source-scope?month=${encodeURIComponent(month)}`,
        { signal, headers: { "x-finance-expected-owner": owner } },
        "Não foi possível carregar as fontes conhecidas.",
      ),
    enabled: open,
    retry: false,
  });
  const current =
    scope.isSuccess && scope.data.month === month ? scope.data : null;
  const list = current?.sources ?? null;
  const selected =
    draft && draft.revision === current?.revision
      ? draft.outsideSources
      : current?.declaration.state === "saved"
        ? current.declaration.outsideSources
        : "";
  const saved =
    current?.declaration.state === "saved" &&
    current.declaration.outsideSources === selected;
  const save = useMutation({
    mutationFn: (choice: {
      revision: string;
      outsideSources: OutsideSources;
    }) =>
      apiRequest<FinancialSourceScope>("/api/finance-review/source-scope", {
        method: "POST",
        headers: { "x-finance-expected-owner": owner },
        body: JSON.stringify({ month, ...choice }),
      }),
    onSuccess: async (result) => {
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, result);
      setDraft(undefined);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409)
        void scope.refetch();
    },
  });

  return (
    <section
      aria-label="Fontes do fechamento"
      className="space-y-2 rounded-md border p-3 text-sm"
    >
      <Button
        type="button"
        variant="ghost"
        className="min-h-11 w-full justify-between whitespace-normal px-1 text-left"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Ver contas e cartões do mês
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "size-4 shrink-0 motion-safe:transition-transform",
            open && "rotate-180",
          )}
        />
      </Button>
      {open && (
        <>
          {scope.isPending && (
            <p
              role="status"
              className="flex items-center gap-2 text-muted-foreground"
            >
              <LoaderCircle
                aria-hidden="true"
                className="size-4 motion-safe:animate-spin"
              />
              Carregando fontes conhecidas…
            </p>
          )}
          {list === null && !scope.isPending && (
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-muted-foreground">Fontes indisponíveis.</p>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => void scope.refetch()}
              >
                Tentar novamente
              </Button>
            </div>
          )}
          {list?.length === 0 && (
            <p>
              Nenhuma conta ou cartão identificado nos registros do InvestLab.
            </p>
          )}
          {!!list?.length && (
            <>
              <p>
                Conferências registradas:{" "}
                {
                  list.filter(({ status }) => status === "review-recorded")
                    .length
                }{" "}
                de {list.length}
              </p>
              <ul className="divide-y">
                {list.map(({ kind, label, status }) => {
                  const { icon: StatusIcon, tone } = statusMarks[status];
                  return (
                    <li
                      key={JSON.stringify([kind, label])}
                      className="grid min-w-0 justify-items-start gap-1.5 py-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-3"
                    >
                      <span className="min-w-0 break-words">
                        {kind === "ACCOUNT" ? "Conta" : "Cartão"}:{" "}
                        {label ?? "sem identificação"}
                      </span>
                      <Badge
                        variant="outline"
                        className={cn(
                          "max-w-full gap-1.5 whitespace-normal font-medium",
                          tone,
                        )}
                      >
                        <StatusIcon
                          aria-hidden="true"
                          className="size-3.5 shrink-0"
                        />
                        <span>{labels[status]}</span>
                      </Badge>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          {current && (
            <div className="space-y-2 border-t pt-2">
              {current.declaration.state === "stale" && (
                <p role="status">
                  A lista mudou. Revise as fontes e faça uma nova declaração.
                </p>
              )}
              <label className="grid items-center gap-1.5 font-medium sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-3">
                Outras fontes neste mês
                <select
                  className="h-11 min-w-0 w-full rounded-md border border-input bg-background px-3 font-normal shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring sm:w-auto"
                  value={selected}
                  disabled={save.isPending || scope.isFetching}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    save.reset();
                    setDraft(
                      value === "reported" || value === "none-known"
                        ? { revision: current.revision, outsideSources: value }
                        : undefined,
                    );
                  }}
                >
                  <option value="">Selecione o que você sabe</option>
                  <option value="reported">Há fontes fora do InvestLab</option>
                  <option value="none-known">Não conheço outras fontes</option>
                </select>
              </label>
              <p className="text-muted-foreground">
                {selected === "reported"
                  ? "Escopo incompleto: fontes externas não conferidas."
                  : "A declaração não confirma a cobertura."}
              </p>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={
                  !selected || saved || save.isPending || scope.isFetching
                }
                onClick={() => {
                  if (selected && !save.isPending && !saved)
                    save.mutate({
                      revision: current.revision,
                      outsideSources: selected,
                    });
                }}
              >
                {save.isPending ? "Salvando…" : "Salvar declaração do mês"}
              </Button>
              {saved && <p role="status">Declaração registrada.</p>}
              {save.isError && (
                <p role="alert" className="text-destructive">
                  {save.error.message}
                </p>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

"use client";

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
  "card-proof-unavailable": "Sem conferência de cartão disponível",
  unidentified: "Falta identificar a conta",
};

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
      <button
        type="button"
        className="min-h-11 font-medium hover:underline"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Ver contas e cartões do mês
      </button>
      {open && (
        <>
          <p className="text-muted-foreground">
            Cobertura não comprovada. A lista mantém as fontes conhecidas mesmo
            quando elas não têm registros no mês.
          </p>
          {scope.isPending && (
            <p role="status">Carregando fontes conhecidas…</p>
          )}
          {list === null && !scope.isPending && (
            <p>
              Fontes indisponíveis.{" "}
              <button
                type="button"
                className="min-h-11 underline"
                onClick={() => void scope.refetch()}
              >
                Tentar novamente
              </button>
            </p>
          )}
          {list?.length === 0 && (
            <p>
              Nenhuma conta ou cartão identificado nos registros do InvestLab.
            </p>
          )}
          {!!list?.length && (
            <>
              <p>
                {
                  list.filter(({ status }) => status === "review-recorded")
                    .length
                }{" "}
                de {list.length} fontes conhecidas com conferência registrada.
              </p>
              <ul className="divide-y">
                {list.map(({ kind, label, status }) => (
                  <li
                    key={JSON.stringify([kind, label])}
                    className="flex flex-wrap justify-between gap-x-3 gap-y-1 py-2"
                  >
                    <span className="min-w-0 break-words">
                      {kind === "ACCOUNT" ? "Conta" : "Cartão"}:{" "}
                      {label ?? "sem identificação"}
                    </span>
                    <span className="text-muted-foreground">
                      {labels[status]}
                    </span>
                  </li>
                ))}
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
              <label className="flex flex-wrap items-center gap-2">
                Outras fontes neste mês
                <select
                  className="min-h-11 max-w-full rounded-md border bg-background px-2"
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
                  ? "Escopo incompleto: há fontes fora do app e elas não foram conferidas."
                  : "O InvestLab não consegue saber se existem outras contas ou cartões."}
                {
                  " A declaração não remove fontes da lista, não comprova a cobertura e não libera conquistas."
                }
              </p>
              <button
                type="button"
                className="min-h-11 rounded-md border px-3 disabled:opacity-50"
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
                Salvar declaração do mês
              </button>
              {saved && (
                <p role="status">
                  Declaração registrada, cobertura não comprovada.
                </p>
              )}
              {save.isError && <p role="alert">{save.error.message}</p>}
            </div>
          )}
        </>
      )}
    </section>
  );
}

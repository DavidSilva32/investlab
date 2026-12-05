"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { apiRequest } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-keys";

type Result =
  | {
      status: "checked";
      attempted: number;
      updated: number;
      hasPending: boolean;
    }
  | { status: "limited" | "busy" | "unavailable" };

function describe(result: Result) {
  switch (result.status) {
    case "limited":
      return "A fonte limitou novas consultas. Os dados anteriores foram mantidos.";
    case "busy":
      return "Já existe uma atualização em andamento.";
    case "unavailable":
      return "Não foi possível atualizar. Os dados anteriores foram mantidos.";
    case "checked": {
      const outcome =
        result.updated > 0
          ? `Empresas atualizadas: ${result.updated}.`
          : result.attempted > 0
            ? "Não chegaram dados novos."
            : "Nenhuma empresa foi atualizada neste lote.";
      return result.hasPending
        ? `${outcome} Ainda há dados pendentes.`
        : outcome;
    }
  }
}

export function DataSourceBatch() {
  const queries = useQueryClient();
  const request = useMutation({
    mutationFn: () =>
      apiRequest<{ cvm: Result; brapi: Result }>(
        "/api/admin/data-sources/batch",
        { method: "POST" },
        "Não foi possível iniciar a atualização.",
      ),
    onSettled: () => {
      void queries.invalidateQueries({ queryKey: ["settings", "sources"] });
      void queries.invalidateQueries({
        queryKey: queryKeys.settings.marketData(),
      });
      void queries.invalidateQueries({
        queryKey: queryKeys.settings.screener(),
      });
    },
  });

  return (
    <Card>
      <CardContent className="space-y-3 p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-semibold">Atualização manual em lote</h3>
            <p className="text-sm text-muted-foreground">
              Verifica dados pendentes nas duas fontes. O agendamento continua
              ativo.
            </p>
          </div>
          <Button
            className="min-h-11 shrink-0"
            type="button"
            disabled={request.isPending}
            onClick={() => request.mutate()}
          >
            <RefreshCw aria-hidden="true" className="size-4" />
            Atualizar balanços e cotações
          </Button>
        </div>
        <div role="status" className="text-sm">
          {request.isPending ? (
            <p>Verificando balanços e cotações…</p>
          ) : request.data ? (
            <dl className="grid gap-2 sm:grid-cols-2">
              <div>
                <dt className="font-medium">Balanços (CVM)</dt>
                <dd>{describe(request.data.cvm)}</dd>
              </div>
              <div>
                <dt className="font-medium">Cotações (BRAPI)</dt>
                <dd>{describe(request.data.brapi)}</dd>
              </div>
            </dl>
          ) : null}
        </div>
        {request.error ? (
          <p role="alert" className="text-sm">
            {request.error.message}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

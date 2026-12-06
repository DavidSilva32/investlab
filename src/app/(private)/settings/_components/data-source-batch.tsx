"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useRef } from "react";
import { toast } from "sonner";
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

type BatchResult = { cvm: Result; brapi: Result };
const notification = {
  id: "data-source-batch",
  description: "Veja os detalhes por fonte na página.",
};

function notifyBatchResult({ cvm, brapi }: BatchResult) {
  const sources = [cvm, brapi];
  const checked = sources.filter((source) => source.status === "checked");

  if (checked.length === sources.length) {
    if (checked.some((source) => source.hasPending)) {
      toast.info("Ainda há dados pendentes.", notification);
    } else {
      toast.success("Verificação concluída nas duas fontes.", notification);
    }
  } else if (checked.length > 0) {
    toast.warning("Verificação parcial das fontes.", notification);
  } else if (sources.every((source) => source.status === "unavailable")) {
    toast.error("Não foi possível verificar as duas fontes.", notification);
  } else if (sources.some((source) => source.status === "limited")) {
    toast.warning("Há limite de consultas nas fontes.", notification);
  } else {
    toast.info("Já existe uma atualização em andamento.", notification);
  }
}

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
  const inFlight = useRef(false);
  const request = useMutation({
    mutationFn: () =>
      apiRequest<BatchResult>(
        "/api/admin/data-sources/batch",
        { method: "POST" },
        "Não foi possível iniciar a atualização.",
      ),
    onSuccess: notifyBatchResult,
    onError: (error) => toast.error(error.message, notification),
    onSettled: () => {
      inFlight.current = false;
      void queries.invalidateQueries({ queryKey: ["settings", "sources"] });
      void queries.invalidateQueries({
        queryKey: queryKeys.settings.marketData(),
      });
      void queries.invalidateQueries({
        queryKey: queryKeys.settings.screener(),
      });
    },
  });

  function start() {
    if (inFlight.current) return;
    inFlight.current = true;
    toast.loading("Verificando balanços e cotações…", {
      id: notification.id,
    });
    request.mutate();
  }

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
            onClick={start}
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

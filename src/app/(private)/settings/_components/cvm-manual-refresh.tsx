"use client";

import { useId, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiRequest } from "@/lib/api-client";

type CvmStatus = {
  source: null | {
    status: "RUNNING" | "COMPLETED" | "FAILED" | "EXPIRED";
    lastSucceededAt: string | null;
    retryAfter: string | null;
  };
};
const cvmRoute = "/api/admin/data-sources/cvm";
const filter = /^[A-Z]{4}[0-9]{1,2}$/;
const dateTime = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
});

export function CvmManualRefresh() {
  const tickerId = useId();
  const [open, setOpen] = useState(false);
  const [ticker, setTicker] = useState("");
  const query = useQuery({
    enabled: open,
    queryKey: ["settings", "sources", "cvm"],
    queryFn: () => apiRequest<CvmStatus>(cvmRoute, { cache: "no-store" }),
    refetchInterval: (state) =>
      state.state.data?.source?.status === "RUNNING" ? 5000 : false,
  });
  const mutation = useMutation({
    mutationFn: (value: string) =>
      apiRequest<{ state: { status: "running" } }>(
        cvmRoute,
        { method: "POST", body: JSON.stringify({ ticker: value }) },
        "Não foi possível iniciar a atualização.",
      ),
    onSettled: () => void query.refetch(),
  });
  const current = query.data?.source;
  const normalized = ticker.trim().toUpperCase();

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="rounded-lg border px-3 py-2"
    >
      <CollapsibleTrigger asChild>
        <Button type="button" variant="ghost" className="min-h-11 gap-2 px-1">
          <RefreshCw aria-hidden="true" className="size-4" />
          Atualizar balanços de uma empresa
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-3 border-t py-3">
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (
              !filter.test(normalized) ||
              mutation.isPending ||
              current?.status === "RUNNING"
            )
              return;
            mutation.mutate(normalized);
          }}
        >
          <Label htmlFor={tickerId}>Código da ação</Label>
          <div className="flex max-w-md flex-wrap gap-2">
            <Input
              id={tickerId}
              placeholder="Ex.: BBSE3"
              value={ticker}
              onChange={(event) => setTicker(event.target.value)}
              className="min-w-32 flex-1"
              maxLength={10}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
            />
            <Button
              type="submit"
              disabled={
                !filter.test(normalized) ||
                mutation.isPending ||
                current?.status === "RUNNING"
              }
            >
              Atualizar balanços
            </Button>
          </div>
        </form>
        <div className="space-y-1 text-sm">
          <p className="text-muted-foreground">
            O cadastro de empresas continua sendo atualizado automaticamente.
          </p>
          {query.error ? <p role="alert">{query.error.message}</p> : null}
          {mutation.error ? <p role="alert">{mutation.error.message}</p> : null}
          <p role="status">
            {current?.status === "RUNNING"
              ? "Atualização da CVM em andamento."
              : mutation.isSuccess
                ? current?.status === "FAILED" || current?.status === "EXPIRED"
                  ? "A tentativa não trouxe novos balanços. Os dados anteriores foram mantidos."
                  : "Solicitação aceita. Veja abaixo quando houve atualização."
                : ""}
          </p>
          {current?.retryAfter && current.status !== "RUNNING" ? (
            <p className="text-muted-foreground">
              A fonte orienta tentar de novo após{" "}
              <time dateTime={current.retryAfter}>
                {dateTime.format(new Date(current.retryAfter))}
              </time>
              .
            </p>
          ) : null}
          {current?.lastSucceededAt ? (
            <p className="text-muted-foreground">
              Último balanço atualizado:{" "}
              <time dateTime={current.lastSucceededAt}>
                {dateTime.format(new Date(current.lastSucceededAt))}
              </time>
            </p>
          ) : null}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

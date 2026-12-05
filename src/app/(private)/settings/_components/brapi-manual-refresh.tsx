"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-keys";

const route = "/api/admin/data-sources/brapi";
const time = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
});
type QuoteSourceStatus = {
  source: null | { status: string; retryAfter: string | null };
};
type BatchResult = { attemptedIssuers: number; updatedIssuers: number };

export function BrapiManualRefresh() {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["settings", "sources", "brapi"],
    queryFn: () => apiRequest<QuoteSourceStatus>(route, { cache: "no-store" }),
    refetchInterval: (state) =>
      state.state.data?.source?.status === "RUNNING" ? 5000 : false,
  });
  const mutation = useMutation({
    mutationFn: () =>
      apiRequest<BatchResult>(
        route,
        { method: "POST" },
        "Não foi possível atualizar as cotações.",
      ),
    onSettled: () => {
      void query.refetch();
      void client.invalidateQueries({
        queryKey: queryKeys.settings.marketData(),
      });
    },
  });
  const busy = mutation.isPending || query.data?.source?.status === "RUNNING";
  const retryAt = query.data?.source?.retryAfter;
  const refreshed = mutation.data?.updatedIssuers ?? 0;
  const attempted = mutation.data?.attemptedIssuers ?? 0;
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <Button
        type="button"
        variant="outline"
        disabled={busy}
        onClick={() => mutation.mutate()}
      >
        <RefreshCw aria-hidden="true" className="size-4" />
        Atualizar cotações
      </Button>
      <p role="status" className="text-sm">
        {busy
          ? "Atualização de cotações em andamento."
          : mutation.isSuccess
            ? refreshed > 0
              ? `Cotações atualizadas para ${refreshed} empresa(s).`
              : attempted > 0
                ? "Não chegaram novas cotações. Os dados anteriores foram mantidos."
                : "Nenhuma cotação precisava de atualização."
            : ""}
      </p>
      {mutation.error ? (
        <p role="alert" className="text-sm">
          {mutation.error.message}
        </p>
      ) : null}
      {retryAt && !busy ? (
        <p className="text-sm text-muted-foreground">
          A fonte orienta tentar de novo após{" "}
          <time dateTime={retryAt}>{time.format(new Date(retryAt))}</time>.
        </p>
      ) : null}
    </div>
  );
}

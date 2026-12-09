"use client";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ApiError, apiRequest } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-keys";
import {
  receiptDate,
  receiptSource,
  type Receipt,
} from "../recibo/import-receipt";
type Review = {
  reviewedAt: string | null;
  changes: Receipt[];
  snapshot: string;
};
export function MonthlyImportReview({
  month,
  ownerScope,
  open,
}: {
  month: string;
  ownerScope: string;
  open: boolean;
}) {
  const client = useQueryClient();
  const key = [
    ...queryKeys.finances.all,
    "month-import-changes",
    ownerScope,
    month,
  ];
  const path =
    "/api/finance-review/import-changes?month=" + encodeURIComponent(month);
  const review = useQuery({
    queryKey: key,
    queryFn: () => apiRequest<Review>(path),
    enabled: open,
  });
  const mark = useMutation({
    mutationFn: (snapshot: string) =>
      apiRequest<Review>(path + "&snapshot=" + snapshot, { method: "POST" }),
    onSuccess: (data) => client.setQueryData(key, data),
  });
  const stale = mark.error instanceof ApiError && mark.error.status === 409;
  return (
    <section
      aria-label="Importações desde a revisão"
      className="space-y-3 rounded-xl border p-3 sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Importações desde a revisão</h3>
        {review.isSuccess && (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={mark.isPending || stale}
            onClick={() => mark.mutate(review.data.snapshot)}
          >
            Marcar como revisado
          </Button>
        )}
      </div>
      {review.isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          Conferindo revisões…
        </p>
      )}
      {review.isError && (
        <p role="alert" className="text-sm">
          Não foi possível verificar o que mudou.
        </p>
      )}
      {mark.isError && (
        <p role="alert" className="text-sm">
          {stale ? (
            <>
              Há uma atualização na revisão. Confira a lista novamente.
              <Button
                type="button"
                variant="link"
                disabled={review.isFetching}
                onClick={() =>
                  void review.refetch().then(({ isSuccess }) => {
                    if (isSuccess) mark.reset();
                  })
                }
              >
                Atualizar lista
              </Button>
            </>
          ) : (
            "Não foi possível marcar como revisado."
          )}
        </p>
      )}
      {review.isSuccess && (
        <div className="space-y-2 text-sm">
          <p className="text-muted-foreground">
            {review.data.reviewedAt
              ? "Última revisão: " +
                receiptDate.format(new Date(review.data.reviewedAt))
              : "Este mês ainda não tem uma revisão de referência."}
          </p>
          {review.data.reviewedAt && review.data.changes.length === 0 && (
            <p>Nenhuma importação nova desde a revisão.</p>
          )}
          {review.data.changes.length > 0 && (
            <ul className="divide-y rounded-lg border px-3">
              {review.data.changes.map((change) => (
                <li
                  key={change.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-1"
                >
                  <span>
                    {receiptSource[change.source]} ·{" "}
                    <time dateTime={change.observedAt}>
                      {receiptDate.format(new Date(change.observedAt))}
                    </time>
                  </span>
                  <Link
                    className="inline-flex min-h-11 items-center text-primary underline"
                    href={`/financas/recibo?mes=${month}&recibo=${change.id}`}
                  >
                    Ver resultado
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Alterações manuais não entram nesta comparação.
      </p>
    </section>
  );
}

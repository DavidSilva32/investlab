"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";
export type Receipt = {
  id: number;
  source: "bank" | "b3";
  observedAt: string;
  result: string | null;
};
export const receiptSource = { bank: "Banco", b3: "B3" };
export const receiptDate = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeZone: "America/Sao_Paulo",
});
export function ImportReceipt({
  month = "",
  receipt = "",
}: {
  month?: string;
  receipt?: string;
}) {
  const query = useQuery({
    queryKey: ["private-import-receipt", month, receipt],
    queryFn: () =>
      apiRequest<Receipt>(
        `/api/finance-review/import-changes?${new URLSearchParams({ month, receipt })}`,
        undefined,
        "Recibo não encontrado.",
      ),
    retry: false,
    gcTime: 0,
    refetchOnMount: "always",
  });
  return (
    <section className="mx-auto max-w-2xl space-y-3">
      <Link
        className="inline-flex min-h-11 items-center px-1 text-sm font-medium text-primary underline"
        href={`/financas?mes=${encodeURIComponent(month)}`}
      >
        Voltar à revisão mensal
      </Link>
      {query.isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          Carregando recibo…
        </p>
      )}
      {query.isError && (
        <p role="alert" className="rounded-xl border px-4 py-3 text-sm">
          Não foi possível abrir este recibo.
        </p>
      )}
      {query.isSuccess && (
        <div className="space-y-3 rounded-xl border p-4 sm:p-6">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {receiptSource[query.data.source]}
          </p>
          <h2 className="text-lg font-semibold">Importação confirmada</h2>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Confirmada em</dt>
              <dd>
                <time dateTime={query.data.observedAt}>
                  {receiptDate.format(new Date(query.data.observedAt))}
                </time>
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Mês de referência</dt>
              <dd>{month}</dd>
            </div>
            {query.data.result && (
              <div className="min-w-0 sm:col-span-2">
                <dt className="text-muted-foreground">Origem do resultado</dt>
                <dd className="break-words font-medium">{query.data.result}</dd>
              </div>
            )}
          </dl>
          <p className="text-sm text-muted-foreground">
            Este recibo confirma que a importação acrescentou dados na revisão
            mensal.
          </p>
        </div>
      )}
    </section>
  );
}

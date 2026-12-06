"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertCircle, CircleDollarSign, Clock3 } from "lucide-react";
import { usePortfolioProventos } from "@/lib/queries/portfolio";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  PortfolioTable,
  type PortfolioTableColumn,
} from "@/components/portfolio-table";

type ProventoItem = {
  id: string;
  fileName: string;
  status: "RECEIVED" | "UPCOMING";
  product: string;
  eventType: string;
  paymentDate: string;
  institution: string | null;
  quantity: string;
  unitPrice: string;
  netValue: string;
  importedAt: string;
};
type ProventosResponse = {
  items: ProventoItem[];
  latestImports: {
    received: LatestProventoImport | null;
    upcoming: LatestProventoImport | null;
  };
};
type LatestProventoImport = {
  fileName: string;
  importedAt: string;
  count: number;
  total: number;
};

const money = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});
const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 8 });
const date = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" });
const dateTime = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
});

function formattedDate(value: string) {
  return date.format(new Date(`${value.slice(0, 10)}T00:00:00Z`));
}

function proventoColumns(
  upcoming: boolean,
): PortfolioTableColumn<ProventoItem>[] {
  return [
    {
      id: "product",
      label: "Ativo",
      width: "17%",
      mobileRole: "primary",
      className: "font-medium",
      value: (item) => item.product,
      render: (item) => item.product,
    },
    {
      id: "event",
      label: "Evento",
      width: "11%",
      value: (item) => item.eventType,
      render: (item) => item.eventType,
    },
    {
      id: "date",
      label: upcoming ? "Previsão" : "Pagamento",
      width: "10%",
      mobileRole: "secondary",
      filterType: "date",
      value: (item) => item.paymentDate.slice(0, 10),
      render: (item) => formattedDate(item.paymentDate),
    },
    {
      id: "institution",
      label: "Instituição",
      width: "15%",
      value: (item) => item.institution,
      render: (item) => item.institution ?? "—",
    },
    {
      id: "quantity",
      label: "Quantidade",
      width: "10%",
      className: "text-right tabular-nums",
      value: (item) => Number(item.quantity),
      render: (item) => number.format(Number(item.quantity)),
    },
    {
      id: "unitPrice",
      label: "Preço unitário",
      width: "12%",
      filterType: "currency",
      className: "text-right tabular-nums",
      value: (item) => Number(item.unitPrice),
      render: (item) => money.format(Number(item.unitPrice)),
    },
    {
      id: "netValue",
      label: "Valor líquido",
      width: "11%",
      mobileRole: "value",
      filterType: "currency",
      className: "text-right font-medium tabular-nums",
      value: (item) => Number(item.netValue),
      render: (item) => money.format(Number(item.netValue)),
    },
    {
      id: "source",
      label: "Origem",
      width: "14%",
      className: "text-xs text-muted-foreground",
      value: (item) => item.fileName,
      render: (item) => (
        <>
          <span
            className="block wrap-anywhere md:truncate"
            title={item.fileName}
          >
            {item.fileName}
          </span>
          <span>{dateTime.format(new Date(item.importedAt))}</span>
        </>
      ),
    },
  ];
}

const receivedColumns = proventoColumns(false);
const upcomingColumns = proventoColumns(true);

function ProventoTable({
  title,
  items,
  upcoming,
}: {
  title: string;
  items: ProventoItem[] | null;
  upcoming: boolean;
}) {
  return (
    <Card
      className="min-w-0"
      role="region"
      aria-label={title}
      aria-busy={items === null || undefined}
    >
      <CardHeader className="pb-3">
        <CardTitle className="text-lg">{title}</CardTitle>
      </CardHeader>
      <CardContent className="px-0">
        {items === null ? (
          <div className="space-y-2 px-4 pb-4" aria-hidden="true">
            {Array.from({ length: 3 }, (_, index) => (
              <Skeleton key={index} className="h-10 w-full" />
            ))}
          </div>
        ) : (
          <PortfolioTable
            columns={upcoming ? upcomingColumns : receivedColumns}
            rows={items}
            emptyMessage={
              upcoming
                ? "A B3 não informou proventos previstos nos arquivos importados."
                : "Nenhum provento recebido foi importado ainda."
            }
            initialSort={{ id: "date", direction: "desc" }}
            preservePageOnRowsChange
          />
        )}
      </CardContent>
    </Card>
  );
}

export function PortfolioProventos() {
  const query = usePortfolioProventos<ProventosResponse>();
  const refetch = query.refetch;
  useEffect(() => {
    const refresh = () => void refetch();
    window.addEventListener("proventos:updated", refresh);
    return () => window.removeEventListener("proventos:updated", refresh);
  }, [refetch]);

  const loading = query.isPending;
  if (query.isError || (!loading && !query.data))
    return (
      <Alert variant="destructive" role="alert">
        <AlertCircle aria-hidden="true" className="size-4" />
        <AlertTitle>Não foi possível carregar os proventos</AlertTitle>
        <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
          <span>Seus dados não foram alterados. Tente novamente.</span>
          <Button
            type="button"
            variant="outline"
            onClick={() => void query.refetch()}
          >
            Tentar novamente
          </Button>
        </AlertDescription>
      </Alert>
    );

  const items = query.data?.items ?? [];
  const { received: receivedImport, upcoming: upcomingImport } = query.data
    ?.latestImports ?? { received: null, upcoming: null };
  const received = items.filter((item) => item.status === "RECEIVED");
  const upcoming = items.filter((item) => item.status === "UPCOMING");

  return (
    <div
      className="space-y-5"
      aria-label={loading ? "Carregando proventos" : undefined}
      aria-busy={loading || undefined}
    >
      {loading && (
        <p className="sr-only" role="status">
          Carregando proventos
        </p>
      )}
      <div>
        <p className="text-sm text-muted-foreground">
          Valores registrados pela B3 nos arquivos importados. Recebidos e
          previstos ficam separados; previsões podem mudar. Cada total mostra
          apenas o arquivo mais recente daquele tipo; os arquivos anteriores
          continuam no histórico abaixo.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardContent className="flex items-center gap-3 p-4 sm:p-5">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
              <CircleDollarSign aria-hidden="true" className="size-5" />
            </span>
            <div>
              <p className="text-sm text-muted-foreground">
                Recebidos no arquivo mais recente
              </p>
              {loading ? (
                <div className="mt-1 space-y-1" aria-hidden="true">
                  <Skeleton className="h-7 w-28 max-w-full" />
                  <Skeleton className="h-3 w-36 max-w-full" />
                </div>
              ) : (
                <>
                  {" "}
                  <p className="text-xl font-semibold tabular-nums">
                    {receivedImport
                      ? money.format(receivedImport.total)
                      : "Sem arquivo"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {receivedImport
                      ? `${receivedImport.count} ${receivedImport.count === 1 ? "registro" : "registros"} · ${formattedDate(receivedImport.importedAt)}`
                      : "Nenhum arquivo importado"}
                  </p>
                </>
              )}

              {receivedImport && receivedImport.total > 0 ? (
                <Button
                  asChild
                  size="sm"
                  variant="link"
                  className="h-auto px-0"
                >
                  <Link
                    href={`/estrategia?aporteCents=${Math.round(receivedImport.total * 100)}#next-contribution`}
                  >
                    Simular como próximo aporte
                  </Link>
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center gap-3 p-4 sm:p-5">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
              <Clock3 aria-hidden="true" className="size-5" />
            </span>
            <div>
              <p className="text-sm text-muted-foreground">
                A receber no arquivo mais recente
              </p>
              {loading ? (
                <div className="mt-1 space-y-1" aria-hidden="true">
                  <Skeleton className="h-7 w-28 max-w-full" />
                  <Skeleton className="h-3 w-36 max-w-full" />
                </div>
              ) : (
                <>
                  {" "}
                  <p className="text-xl font-semibold tabular-nums">
                    {upcomingImport
                      ? money.format(upcomingImport.total)
                      : "Sem arquivo"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {upcomingImport
                      ? `${upcomingImport.count} ${upcomingImport.count === 1 ? "previsão" : "previsões"} · ${formattedDate(upcomingImport.importedAt)}`
                      : "Nenhum arquivo importado"}
                  </p>
                </>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
      {!loading && items.length === 0 ? (
        <Alert>
          <AlertTitle>Importe seus relatórios de proventos</AlertTitle>
          <AlertDescription>
            Na carteira, escolha Importar dados e envie o XLSX de “Proventos
            Recebidos” ou “Proventos a Receber” baixado na Área do Investidor da
            B3. Você confere os registros antes de salvar.
          </AlertDescription>
        </Alert>
      ) : null}
      <ProventoTable
        title="Proventos recebidos"
        items={loading ? null : received}
        upcoming={false}
      />
      <ProventoTable
        title="Proventos a receber"
        items={loading ? null : upcoming}
        upcoming
      />
    </div>
  );
}

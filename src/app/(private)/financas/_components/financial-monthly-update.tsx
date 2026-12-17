"use client";

import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PortfolioImport } from "@/components/portfolio-import";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { apiRequest } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-keys";

import { MonthlyImportReview } from "./monthly-import-review";

type Evidence = { bank: string | null; b3: string | null };
const dateLabel = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeZone: "America/Sao_Paulo",
});

export function FinancialMonthlyUpdate({
  children,
  month,
  onBankImport,
  ownerScope,
}: {
  children?: ReactNode;
  month: string;
  onBankImport: () => void;
  ownerScope?: string | null;
}) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [b3Open, setB3Open] = useState(false);
  const evidence = useQuery({
    queryKey: [...queryKeys.finances.all, "month-import-evidence", month],
    queryFn: () =>
      apiRequest<Evidence>(
        "/api/financial-statement-import/month-evidence?month=" +
          encodeURIComponent(month),
        undefined,
        "Não foi possível confirmar as importações deste mês.",
      ),
    enabled: open,
  });
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="max-w-full space-y-2 data-[state=open]:w-full"
    >
      <CollapsibleTrigger asChild>
        <Button type="button" variant="outline" className="min-h-11">
          Importações do mês
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-3">
        {evidence.isPending && (
          <p role="status" className="text-sm">
            Conferindo importações…
          </p>
        )}
        {evidence.isError && (
          <div className="space-y-1">
            <p role="status" className="text-sm">
              Não deu para conferir o histórico. Você ainda pode importar.
            </p>
            <Button
              type="button"
              variant="link"
              onClick={() => void evidence.refetch()}
            >
              Tentar novamente
            </Button>
          </div>
        )}
        <ul className="grid gap-2 sm:grid-cols-2">
          {(
            [
              {
                key: "bank",
                label: "Importar extrato neste mês",
                openImport: onBankImport,
              },
              {
                key: "b3",
                label: "Importar arquivo da B3",
                openImport: () => setB3Open(true),
              },
            ] as const
          ).map(({ key, label, openImport }) => {
            const date = evidence.data?.[key];
            return (
              <li key={key} className="min-w-0 space-y-1 rounded-lg border p-2">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 max-w-full"
                  onClick={openImport}
                >
                  {label}
                </Button>
                {date ? (
                  <p className="text-sm">
                    Confirmado em{" "}
                    <time dateTime={date}>
                      {dateLabel.format(new Date(date))}
                    </time>
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
        {ownerScope && (
          <details
            className="min-w-0 rounded-lg border"
            onToggle={(event) => setReviewOpen(event.currentTarget.open)}
          >
            <summary className="min-h-11 cursor-pointer p-3 text-sm font-medium">
              Revisar importações
            </summary>
            {reviewOpen && (
              <MonthlyImportReview
                month={month}
                ownerScope={ownerScope}
                open={open}
              />
            )}
          </details>
        )}
        {children}
        <Sheet open={b3Open} onOpenChange={setB3Open}>
          <SheetContent className="flex max-h-dvh w-full flex-col sm:max-w-4xl">
            <SheetHeader className="shrink-0 pr-8">
              <SheetTitle>Arquivo da B3</SheetTitle>
              <SheetDescription>
                Ao voltar, a revisão permanece neste mês.
              </SheetDescription>
            </SheetHeader>
            <div
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
              role="region"
              aria-label="Importação e conciliação da B3"
            >
              <PortfolioImport
                singleFile
                onConfirmed={() => {
                  void evidence.refetch();
                  if (ownerScope)
                    void client.invalidateQueries({
                      queryKey: [
                        ...queryKeys.finances.all,
                        "month-import-changes",
                        ownerScope,
                        month,
                      ],
                    });
                }}
              />
            </div>
            <Button
              type="button"
              variant="outline"
              className="mx-4 mb-4 min-h-11 shrink-0 sm:self-end"
              onClick={() => setB3Open(false)}
            >
              Voltar ao mês
            </Button>
          </SheetContent>
        </Sheet>
      </CollapsibleContent>
    </Collapsible>
  );
}

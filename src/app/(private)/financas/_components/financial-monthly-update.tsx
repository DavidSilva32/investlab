"use client";

import { useState } from "react";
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
import { ContributionReviewLine } from "./monthly-contribution";

type Evidence = { bank: string | null; b3: string | null };
const dateLabel = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeZone: "America/Sao_Paulo",
});

export function FinancialMonthlyUpdate({
  month,
  onBankImport,
  ownerScope,
}: {
  month: string;
  onBankImport: () => void;
  ownerScope?: string | null;
}) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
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
  const missing =
    evidence.data?.bank && !evidence.data.b3
      ? "b3"
      : evidence.data?.b3 && !evidence.data.bank
        ? "bank"
        : null;

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="space-y-2">
      <CollapsibleTrigger asChild>
        <Button type="button" className="min-h-11">
          Atualizar este mês
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Comece por qualquer fonte. Não é necessário importar as duas.
        </p>
        {evidence.isPending && (
          <p role="status" className="text-sm">
            Conferindo importações…
          </p>
        )}
        {evidence.isError && (
          <div className="space-y-1">
            <p role="status" className="text-sm">
              Não foi possível conferir as importações deste mês.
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
                label: "Extrato do banco",
                openImport: onBankImport,
              },
              {
                key: "b3",
                label: "Arquivo da B3",
                openImport: () => setB3Open(true),
              },
            ] as const
          ).map(({ key, label, openImport }) => {
            const date = evidence.data?.[key];
            return (
              <li key={key} className="min-w-0 space-y-1 rounded-lg border p-2">
                <Button
                  type="button"
                  variant={missing === key ? "default" : "outline"}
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
                ) : (
                  evidence.isSuccess && (
                    <p className="text-sm text-muted-foreground">
                      {missing === key
                        ? "Próxima ação, se precisar."
                        : "Sem confirmação para este mês."}
                    </p>
                  )
                )}
              </li>
            );
          })}
        </ul>
        {ownerScope && (
          <>
            <ContributionReviewLine month={month} owner={ownerScope} />
            <MonthlyImportReview
              month={month}
              ownerScope={ownerScope}
              open={open}
            />
          </>
        )}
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

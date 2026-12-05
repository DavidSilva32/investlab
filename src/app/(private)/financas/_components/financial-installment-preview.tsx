"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { installmentPreview } from "@/lib/installment-preview";
import { formatCurrencyCents } from "@/lib/portfolio-money";

const errorMessages = {
  amount: "Informe um valor maior que zero, como 100,00.",
  count: "Informe de 2 a 60 parcelas.",
  tooSmall: "O valor precisa dar pelo menos um centavo por parcela.",
  date: "Informe uma data válida para a primeira parcela.",
};

export function FinancialInstallmentPreview() {
  const [amount, setAmount] = useState("");
  const [count, setCount] = useState("");
  const [firstDate, setFirstDate] = useState("");
  const [preview, setPreview] = useState<ReturnType<
    typeof installmentPreview
  > | null>(null);
  const error = preview?.error;

  return (
    <Collapsible>
      <Card>
        <CardHeader>
          <CardTitle>
            <CollapsibleTrigger asChild>
              <Button
                variant="ghost"
                className="group h-auto w-full justify-between whitespace-normal px-0 text-left text-base font-semibold"
              >
                Simular compra parcelada
                <ChevronDown
                  aria-hidden="true"
                  className="shrink-0 transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none"
                />
              </Button>
            </CollapsibleTrigger>
          </CardTitle>
        </CardHeader>
        <CollapsibleContent>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Veja quanto cai em cada mês. Nenhum lançamento será salvo.
            </p>
            <form
              className="space-y-4"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                setPreview(installmentPreview(amount, count, firstDate));
              }}
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="min-w-0 space-y-2">
                  <Label htmlFor="installment-total">Valor total (R$)</Label>
                  <Input
                    id="installment-total"
                    inputMode="decimal"
                    placeholder="100,00"
                    maxLength={15}
                    value={amount}
                    onChange={(event) => {
                      setAmount(event.target.value);
                      setPreview(null);
                    }}
                  />
                </div>
                <div className="min-w-0 space-y-2">
                  <Label htmlFor="installment-count">Número de parcelas</Label>
                  <Input
                    id="installment-count"
                    inputMode="numeric"
                    placeholder="3"
                    maxLength={2}
                    value={count}
                    onChange={(event) => {
                      setCount(event.target.value);
                      setPreview(null);
                    }}
                  />
                </div>
                <div className="min-w-0 space-y-2">
                  <Label htmlFor="installment-date">Primeiro vencimento</Label>
                  <Input
                    id="installment-date"
                    className="min-w-0"
                    type="date"
                    min="1900-01-01"
                    max="2099-12-31"
                    value={firstDate}
                    onChange={(event) => {
                      setFirstDate(event.target.value);
                      setPreview(null);
                    }}
                  />
                </div>
              </div>
              <Button type="submit">Ver parcelas</Button>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {errorMessages[error]}
                </p>
              )}
            </form>
            {preview && !preview.error && (
              <section
                aria-live="polite"
                aria-label="Prévia de parcelas"
                className="space-y-2"
              >
                <h3 className="text-sm font-medium">
                  Total: {formatCurrencyCents(preview.totalCents)}
                </h3>
                <ol className="divide-y rounded-md border">
                  {preview.rows.map((row, index) => (
                    <li
                      key={row.date}
                      className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 p-2 text-sm"
                    >
                      <span className="text-muted-foreground">
                        {index + 1}ª parcela ·{" "}
                        <time dateTime={row.date}>
                          {row.date.split("-").reverse().join("/")}
                        </time>
                      </span>
                      <span className="font-medium tabular-nums">
                        {formatCurrencyCents(row.cents)}
                      </span>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}

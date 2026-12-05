"use client";

import { ChevronDown } from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ReserveYieldResult } from "@/components/reserve-yield-result";
import {
  defaultReserveCdiPercentage,
  type ReserveYieldResponse,
} from "@/lib/reserve-yield-display";
import { apiRequest } from "@/lib/api-client";

const unavailableMessage =
  "Não foi possível simular agora. Tente novamente em instantes.";

export function ReserveYieldSimulator({ hasBalance }: { hasBalance: boolean }) {
  const fieldId = useId();
  const [rate, setRate] = useState(String(defaultReserveCdiPercentage));
  const [rateEdited, setRateEdited] = useState(false);
  const [result, setResult] = useState<ReserveYieldResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  function updateRate(value: string) {
    setRate(value);
    setRateEdited(true);
    setResult(null);
    setError("");
  }

  async function simulate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResult(null);
    setError("");
    const input = rate.trim();
    const cdiPercentage = Number(input.replace(",", "."));
    if (
      !/^\d{1,4}(?:[.,]\d{1,6})?$/.test(input) ||
      cdiPercentage <= 0 ||
      cdiPercentage > 1000
    ) {
      setError("Informe um percentual maior que 0 e de até 1.000% do CDI.");
      return;
    }

    setLoading(true);
    try {
      const data = await apiRequest<ReserveYieldResponse>(
        "/api/portfolio/chat/query",
        {
          method: "POST",
          body: JSON.stringify({
            intent: "reserve-yield",
            cdiPercentage: rateEdited ? cdiPercentage : undefined,
          }),
        },
      );
      setResult(data);
    } catch {
      setError(unavailableMessage);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Collapsible className="mt-3 border-t pt-2">
      <CollapsibleTrigger className="group inline-flex min-h-10 items-center gap-2 rounded text-sm font-medium text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        Simular rendimento da reserva
        <ChevronDown
          aria-hidden="true"
          className="size-4 motion-safe:transition-transform group-data-[state=open]:rotate-180"
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        {hasBalance ? (
          <form className="mt-3 space-y-3" onSubmit={simulate}>
            <p id={`${fieldId}-help`} className="text-sm text-muted-foreground">
              100% do CDI é o padrão. Troque pela taxa que quiser simular.
            </p>
            <div className="flex flex-wrap items-end gap-2">
              <div className="w-full space-y-1.5 sm:w-40">
                <Label htmlFor={fieldId}>Percentual do CDI</Label>
                <Input
                  id={fieldId}
                  aria-describedby={`${fieldId}-help`}
                  inputMode="decimal"
                  placeholder="Ex.: 105,5"
                  maxLength={11}
                  value={rate}
                  onChange={(event) => updateRate(event.target.value)}
                  disabled={loading}
                />
              </div>
              <Button type="submit" disabled={loading}>
                {loading ? "Calculando…" : "Simular"}
              </Button>
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            {result && (
              <div role="status">
                {result.reserveYield ? (
                  <ReserveYieldResult result={result.reserveYield} />
                ) : (
                  <p className="rounded-md border bg-muted/30 p-3 text-sm whitespace-pre-line">
                    {result.message}
                  </p>
                )}
              </div>
            )}
          </form>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">
            Informe o saldo da reserva antes de simular. Sem esse dado não há
            como calcular um valor em reais.
          </p>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

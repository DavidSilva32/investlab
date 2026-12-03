"use client";

import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ReserveYieldResult } from "@/components/reserve-yield-result";
import type { ReserveYieldResponse } from "@/lib/reserve-yield-display";
import { apiRequest } from "@/lib/api-client";

const unavailableMessage =
  "Não foi possível simular agora. Tente novamente em instantes.";

export function ReserveYieldSimulator({ hasBalance }: { hasBalance: boolean }) {
  const fieldId = useId();
  const [rate, setRate] = useState("");
  const [result, setResult] = useState<ReserveYieldResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  function updateRate(value: string) {
    setRate(value);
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
          body: JSON.stringify({ intent: "reserve-yield", cdiPercentage }),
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
    <details className="mt-4 border-t pt-3">
      <summary className="w-fit cursor-pointer rounded text-sm font-medium text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        Simular rendimento da reserva
      </summary>
      {hasBalance ? (
        <form className="mt-3 space-y-3" onSubmit={simulate}>
          <p id={`${fieldId}-help`} className="text-sm text-muted-foreground">
            Estimativa por dia útil e mês. Não altera sua reserva.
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
            <Button
              type="button"
              variant="outline"
              onClick={() => updateRate("100")}
              disabled={loading}
            >
              Usar exemplo: 100%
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
          Informe o saldo da reserva antes de simular. Sem esse dado não há como
          calcular um valor em reais.
        </p>
      )}
    </details>
  );
}

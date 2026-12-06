"use client";

import { type SyntheticEvent, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { formatCurrencyCents } from "@/lib/portfolio-money";
import {
  simulateWithdrawalScenario,
  type WithdrawalScenario,
} from "@/lib/withdrawal-scenario";

const examples = ["3", "3,5", "4"] as const;
const percentageFormatter = new Intl.NumberFormat("pt-BR", {
  maximumFractionDigits: 2,
});

function AmountInput({
  id,
  label,
  optional,
  value,
  onChange,
}: {
  id: string;
  label: string;
  optional?: boolean;
  value?: string;
  onChange?: (value: string) => void;
}) {
  return (
    <div className="space-y-2">
      <label className="text-sm font-medium" htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <span
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground"
          aria-hidden="true"
        >
          R$
        </span>
        <Input
          id={id}
          name={id}
          inputMode="decimal"
          autoComplete="off"
          maxLength={19}
          required={!optional}
          value={value}
          onChange={
            onChange
              ? (event) => onChange(event.currentTarget.value)
              : undefined
          }
          className="pl-10"
        />
      </div>
    </div>
  );
}

export function WithdrawalScenarioCalculator() {
  const [annualRate, setAnnualRate] = useState("");
  const [result, setResult] = useState<WithdrawalScenario>();
  const [includeCoverage, setIncludeCoverage] = useState(false);
  const [monthlyIncome, setMonthlyIncome] = useState("");
  const [temporaryBalance, setTemporaryBalance] = useState("");

  function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (key: string) => String(data.get(key) ?? "");
    setResult(
      simulateWithdrawalScenario({
        monthlyCost: text("withdrawal-cost"),
        annualRate,
        monthlyIncome: text("withdrawal-income"),
        temporaryBalance: text("withdrawal-balance"),
      }),
    );
  }

  return (
    <Collapsible className="rounded-xl border bg-card">
      <CollapsibleTrigger asChild>
        <Button
          variant="ghost"
          className="group h-auto w-full justify-between gap-4 px-4 py-4 text-left whitespace-normal"
        >
          <span>Simular independência financeira</span>
          <ChevronDown
            className="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180"
            aria-hidden="true"
          />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-4 border-t p-4">
        <p className="text-sm text-muted-foreground">
          Veja quanto patrimônio um cenário exigiria para cobrir seus gastos.
        </p>
        <form
          onSubmit={submit}
          onChange={() => setResult(undefined)}
          className="space-y-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <AmountInput
              id="withdrawal-cost"
              label="Quanto você precisa por mês?"
            />
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="withdrawal-rate">
                Retirada por ano (%)
              </label>
              <Input
                id="withdrawal-rate"
                value={annualRate}
                onChange={(event) => setAnnualRate(event.currentTarget.value)}
                inputMode="decimal"
                maxLength={6}
                required
              />
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                Exemplos:
                {examples.map((value) => (
                  <Button
                    key={value}
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-pressed={annualRate === value}
                    onClick={() => {
                      setAnnualRate(value);
                      setResult(undefined);
                    }}
                  >
                    {value}%
                  </Button>
                ))}
              </div>
            </div>
          </div>
          <Collapsible open={includeCoverage} onOpenChange={setIncludeCoverage}>
            <CollapsibleTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                className="h-auto justify-start gap-2 px-0 text-left whitespace-normal"
              >
                <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
                Calcular por quanto tempo meu saldo dura
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="mt-3 space-y-3">
              <p className="text-sm text-muted-foreground">
                Use só o saldo separado para gastar. Não inclua sua reserva ou
                dinheiro já destinado a outro objetivo. Informe 0 se não houver
                outra renda.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <AmountInput
                  id="withdrawal-income"
                  label="Outra renda mensal líquida"
                  value={monthlyIncome}
                  onChange={setMonthlyIncome}
                  optional
                />
                <AmountInput
                  id="withdrawal-balance"
                  label="Saldo separado para gastar"
                  value={temporaryBalance}
                  onChange={setTemporaryBalance}
                  optional
                />
              </div>
            </CollapsibleContent>
          </Collapsible>
          <Button type="submit" className="w-full sm:w-auto">
            Calcular cenário
          </Button>
        </form>
        {result?.kind === "missing-cost" && (
          <p role="alert" className="text-sm text-destructive">
            Informe um gasto mensal válido, maior que zero.
          </p>
        )}
        {result?.kind === "missing-rate" && (
          <p role="alert" className="text-sm text-destructive">
            Informe uma taxa maior que 0% e de até 100% ao ano.
          </p>
        )}
        {result?.kind === "result" && (
          <div role="status" className="space-y-3">
            <div className="rounded-lg bg-muted/60 p-4">
              <p className="text-sm font-medium">
                Patrimônio necessário no cenário
              </p>
              <p className="mt-1 text-2xl font-semibold">
                {formatCurrencyCents(result.targetCents)}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {formatCurrencyCents(result.expenseCents)} por mês a{" "}
                {percentageFormatter.format(result.rateBps / 100)}% de retirada
                ao ano.
              </p>
            </div>
            {includeCoverage && (
              <div className="rounded-lg border p-4">
                <p className="text-sm font-medium">
                  Quanto tempo o saldo cobre
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {result.coverage.kind === "missing"
                    ? "Informe a outra renda mensal e o saldo válido para estimar o tempo."
                    : result.coverage.kind === "income-covers"
                      ? "A renda informada cobre o gasto mensal, sem usar esse saldo."
                      : `${result.coverage.months.toLocaleString("pt-BR")} meses completos, sem contar rendimentos desse saldo.`}
                </p>
              </div>
            )}
            <p className="text-sm text-muted-foreground">
              Simulação em reais, sem inflação, impostos, taxas ou mudança de
              gastos. A taxa não garante que o dinheiro dure. Nenhum dado foi
              salvo.
            </p>
          </div>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

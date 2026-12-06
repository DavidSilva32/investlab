"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  formatAmountInput,
  getCurrencyInputSelection,
  resolveCurrencyInputSelection,
  type CurrencyInputSelection,
} from "@/lib/currency-input";
import { apiRequest } from "@/lib/api-client";
import { formatCurrencyCents } from "@/lib/portfolio-money";

type CapacityResult = {
  month: string;
  realizedIncomeCents: string | null;
  realizedExpenseCents: string | null;
  baselineIncomeCents: string | null;
  baselineExpenseCents: string | null;
  baseBalanceCents: string | null;
  incomeCents: string | null;
  expenseCents: string | null;
  simulatedBalanceCents: string | null;
  status: "positive" | "zero" | "negative" | "unavailable";
  completeness: "recorded_only" | "no_data";
  canSimulateStrategy: boolean;
};

type Props = { month: string; disabled?: boolean };

const monthNow = () => {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts();
  return `${parts.find((part) => part.type === "year")?.value}-${parts.find((part) => part.type === "month")?.value}`;
};

const formatInputCents = (value: string | null) =>
  value === null ? "" : formatAmountInput(value);

const parseMaskedCents = (value: string) => {
  const digits = value.replace(/\D/g, "");
  if (digits === "") return null;
  return digits.replace(/^0+(?=\d)/, "");
};

const exceedsMaximum = (value: string | null) =>
  value !== null && value.length > 14;

function rentAdjustment(
  expenses: string | null,
  current: string | null,
  replacement: string | null,
) {
  if (expenses === null || current === null || replacement === null) {
    return { status: "missing" } as const;
  }
  if (
    exceedsMaximum(expenses) ||
    exceedsMaximum(current) ||
    exceedsMaximum(replacement)
  ) {
    return { status: "too_large" } as const;
  }
  if (BigInt(current) > BigInt(expenses)) {
    return { status: "current_not_in_expenses" } as const;
  }

  const delta = (BigInt(replacement) - BigInt(current)).toString();
  const adjusted = (BigInt(expenses) + BigInt(delta)).toString();
  if (exceedsMaximum(adjusted)) return { status: "too_large" } as const;
  return { status: "ready", delta, adjusted } as const;
}

export function FinancialCapacitySimulator({ month, disabled = false }: Props) {
  const [open, setOpen] = useState(false);
  const [incomeCents, setIncomeCents] = useState<string | null>(null);
  const [expenseCents, setExpenseCents] = useState<string | null>(null);
  const [rentMode, setRentMode] = useState(false);
  const [incomeChangeMode, setIncomeChangeMode] = useState(false);
  const [newIncomeCents, setNewIncomeCents] = useState<string | null>(null);
  const newIncomeInputRef = useRef<HTMLInputElement>(null);
  const newIncomeSelectionRef = useRef<CurrencyInputSelection | null>(null);
  const [incomeLossMode, setIncomeLossMode] = useState(false);
  const [lostIncomeCents, setLostIncomeCents] = useState<string | null>(null);
  const lostIncomeInputRef = useRef<HTMLInputElement>(null);
  const lostIncomeSelectionRef = useRef<CurrencyInputSelection | null>(null);
  const [currentRentCents, setCurrentRentCents] = useState<string | null>(null);
  const [newRentCents, setNewRentCents] = useState<string | null>(null);
  const currentRentInputRef = useRef<HTMLInputElement>(null);
  const newRentInputRef = useRef<HTMLInputElement>(null);
  const currentRentSelectionRef = useRef<CurrencyInputSelection | null>(null);
  const newRentSelectionRef = useRef<CurrencyInputSelection | null>(null);
  const [selectionVersion, setSelectionVersion] = useState(0);
  const [simulation, setSimulation] = useState<CapacityResult | null>(null);
  const [baseline, setBaseline] = useState<CapacityResult | null>(null);
  const [baselineLoading, setBaselineLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const incomeInputRef = useRef<HTMLInputElement>(null);
  const expenseInputRef = useRef<HTMLInputElement>(null);
  const incomeSelectionRef = useRef<CurrencyInputSelection | null>(null);
  const expenseSelectionRef = useRef<CurrencyInputSelection | null>(null);
  const requestGenerationRef = useRef(0);
  const canSimulate = month >= monthNow();
  const currentSimulation = simulation?.month === month ? simulation : null;
  const currentBaseline = baseline?.month === month ? baseline : null;
  const incompleteForecast = currentBaseline?.baseBalanceCents === null;
  const realizedIncome = currentBaseline?.realizedIncomeCents ?? null;
  const realizedExpenses = currentBaseline?.realizedExpenseCents ?? null;
  const showRealized =
    incompleteForecast &&
    (realizedIncome !== null || realizedExpenses !== null);
  const incomeInvalid = exceedsMaximum(incomeCents);
  const expensesInvalid = exceedsMaximum(expenseCents);
  const rent = rentAdjustment(expenseCents, currentRentCents, newRentCents);
  const simulationExpenseCents = rentMode
    ? rent.status === "ready"
      ? rent.adjusted
      : null
    : expenseCents;

  const lostIncomeInvalid = exceedsMaximum(lostIncomeCents);
  const lossTooHigh =
    incomeLossMode &&
    incomeCents !== null &&
    lostIncomeCents !== null &&
    !incomeInvalid &&
    !lostIncomeInvalid &&
    BigInt(lostIncomeCents) > BigInt(incomeCents);
  const newIncomeInvalid = exceedsMaximum(newIncomeCents);
  const incomeChangeDelta =
    incomeChangeMode &&
    incomeCents !== null &&
    newIncomeCents !== null &&
    !incomeInvalid &&
    !newIncomeInvalid
      ? (BigInt(newIncomeCents) - BigInt(incomeCents)).toString()
      : null;
  const simulationIncomeCents = incomeChangeMode
    ? incomeChangeDelta === null
      ? null
      : newIncomeCents
    : incomeLossMode
      ? incomeCents !== null &&
        lostIncomeCents !== null &&
        !incomeInvalid &&
        !lostIncomeInvalid &&
        !lossTooHigh
        ? (BigInt(incomeCents) - BigInt(lostIncomeCents)).toString()
        : null
      : incomeCents;

  useLayoutEffect(() => {
    const fields = [
      [incomeInputRef.current, incomeSelectionRef],
      [expenseInputRef.current, expenseSelectionRef],
      [currentRentInputRef.current, currentRentSelectionRef],
      [newRentInputRef.current, newRentSelectionRef],
      [lostIncomeInputRef.current, lostIncomeSelectionRef],
      [newIncomeInputRef.current, newIncomeSelectionRef],
    ] as const;
    for (const [input, selectionRef] of fields) {
      const selection = selectionRef.current;
      if (!input || !selection) continue;
      const resolved = resolveCurrencyInputSelection(input.value, selection);
      input.setSelectionRange(resolved.start, resolved.end, resolved.direction);
      selectionRef.current = null;
    }
  }, [
    incomeCents,
    expenseCents,
    currentRentCents,
    newRentCents,
    lostIncomeCents,
    newIncomeCents,
    selectionVersion,
  ]);

  async function loadBaseline() {
    const requestGeneration = ++requestGenerationRef.current;
    setBaselineLoading(true);
    try {
      const result = await apiRequest<CapacityResult>(
        "/api/finance-capacity",
        { method: "POST", body: JSON.stringify({ month }) },
        "Não foi possível carregar os valores do mês.",
      );
      if (requestGeneration !== requestGenerationRef.current) return;
      setBaseline(result);
      setIncomeCents(result.baselineIncomeCents);
      setExpenseCents(result.baselineExpenseCents);
    } catch (error) {
      if (requestGeneration !== requestGenerationRef.current) return;
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível carregar os valores do mês.",
      );
    } finally {
      if (requestGeneration === requestGenerationRef.current) {
        setBaselineLoading(false);
      }
    }
  }

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) {
      requestGenerationRef.current += 1;
      setBaselineLoading(false);
      setLoading(false);
      setSimulation(null);
      setBaseline(null);
      setIncomeCents(null);
      setExpenseCents(null);
      setRentMode(false);
      setIncomeLossMode(false);
      setIncomeChangeMode(false);
      setNewIncomeCents(null);
      setLostIncomeCents(null);
      setCurrentRentCents(null);
      setNewRentCents(null);
      return;
    }
    if (canSimulate && !baselineLoading) {
      setSimulation(null);
      void loadBaseline();
    }
  }

  function handleAmountChange(
    value: string,
    selectionStart: number | null,
    selectionEnd: number | null,
    selectionDirection: "forward" | "backward" | "none" | null,
    selectionRef: { current: CurrencyInputSelection | null },
    setAmount: (amount: string | null) => void,
  ) {
    requestGenerationRef.current += 1;
    setLoading(false);
    const nextValue = formatAmountInput(value);
    const start = selectionStart ?? value.length;
    const end = selectionEnd ?? start;
    selectionRef.current = getCurrencyInputSelection(
      value,
      nextValue,
      start,
      end,
      selectionDirection,
    );
    setSelectionVersion((version) => version + 1);
    setAmount(parseMaskedCents(value));
    setSimulation(null);
  }

  async function simulate(incomeCents: string, expenseCents: string) {
    const requestGeneration = ++requestGenerationRef.current;
    setLoading(true);
    try {
      const result = await apiRequest<CapacityResult>(
        "/api/finance-capacity",
        {
          method: "POST",
          body: JSON.stringify({ month, incomeCents, expenseCents }),
        },
        "Não foi possível simular a capacidade mensal.",
      );
      if (requestGeneration !== requestGenerationRef.current) return;
      setSimulation(result);
    } catch (error) {
      if (requestGeneration !== requestGenerationRef.current) return;
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível simular a capacidade mensal.",
      );
    } finally {
      if (requestGeneration === requestGenerationRef.current) {
        setLoading(false);
      }
    }
  }

  return (
    <Collapsible open={open} onOpenChange={handleOpenChange}>
      <section className="rounded-xl border bg-card">
        <CollapsibleTrigger asChild>
          <Button
            variant="ghost"
            className="h-auto w-full justify-between rounded-xl px-4 py-3 text-left"
            aria-label="Simular mudança no mês"
            disabled={disabled}
          >
            <span className="flex items-center gap-2">
              <Sparkles aria-hidden="true" className="size-4 text-primary" />
              <span className="font-medium">Simular mudança no mês</span>
            </span>
            <ChevronDown
              aria-hidden="true"
              className={`size-4 transition-transform ${open ? "rotate-180" : ""}`}
            />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="space-y-4 border-t px-4 py-4">
            <p className="text-sm text-muted-foreground">
              Ajuste os totais para ver o saldo resultante. No mês atual, a base
              inclui valores previstos e lançamentos já realizados sem previsão;
              em meses futuros, usa os valores previstos cadastrados. A
              simulação não altera seus registros.
            </p>
            {!canSimulate ? (
              <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
                Esta simulação está disponível apenas para o mês atual ou
                futuros. Os meses anteriores permanecem como histórico.
              </p>
            ) : (
              <>
                {showRealized && (
                  <div className="space-y-2">
                    <p className="font-medium">Realizado até agora</p>
                    <dl className="grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <dt className="text-muted-foreground">Entradas</dt>
                        <dd className="font-semibold tabular-nums">
                          {realizedIncome === null
                            ? "Sem registro"
                            : formatCurrencyCents(realizedIncome)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Saídas</dt>
                        <dd className="font-semibold tabular-nums">
                          {realizedExpenses === null
                            ? "Sem registro"
                            : formatCurrencyCents(realizedExpenses)}
                        </dd>
                      </div>
                    </dl>
                  </div>
                )}
                {incompleteForecast && (
                  <p className="text-sm text-muted-foreground">
                    Não há previsão completa do mês. Para testar um cenário,
                    informe renda e despesas estimadas.
                  </p>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="capacity-month-income">Renda do mês</Label>
                    <Input
                      ref={incomeInputRef}
                      id="capacity-month-income"
                      type="text"
                      inputMode="decimal"
                      placeholder="R$ 0,00"
                      value={formatInputCents(incomeCents)}
                      disabled={baselineLoading || loading}
                      aria-invalid={incomeInvalid}
                      aria-describedby={
                        incomeInvalid
                          ? "capacity-month-income-error"
                          : undefined
                      }
                      onChange={(event) => {
                        handleAmountChange(
                          event.target.value,
                          event.target.selectionStart,
                          event.target.selectionEnd,
                          event.target.selectionDirection,
                          incomeSelectionRef,
                          setIncomeCents,
                        );
                      }}
                    />
                    {incomeInvalid && (
                      <p
                        id="capacity-month-income-error"
                        role="alert"
                        className="text-sm text-status-danger"
                      >
                        Informe até R$ 999.999.999.999,99.
                      </p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="capacity-month-expenses">
                      Despesas do mês
                    </Label>
                    <Input
                      ref={expenseInputRef}
                      id="capacity-month-expenses"
                      type="text"
                      inputMode="decimal"
                      placeholder="R$ 0,00"
                      value={formatInputCents(expenseCents)}
                      disabled={baselineLoading || loading}
                      aria-invalid={expensesInvalid}
                      aria-describedby={
                        expensesInvalid
                          ? "capacity-month-expenses-error"
                          : undefined
                      }
                      onChange={(event) => {
                        handleAmountChange(
                          event.target.value,
                          event.target.selectionStart,
                          event.target.selectionEnd,
                          event.target.selectionDirection,
                          expenseSelectionRef,
                          setExpenseCents,
                        );
                      }}
                    />
                    {expensesInvalid && (
                      <p
                        id="capacity-month-expenses-error"
                        role="alert"
                        className="text-sm text-status-danger"
                      >
                        Informe até R$ 999.999.999.999,99.
                      </p>
                    )}
                  </div>
                </div>
                <div className="space-y-3 rounded-lg border p-3">
                  <label className="flex min-h-8 items-center gap-2 text-sm font-medium">
                    <Checkbox
                      checked={rentMode}
                      disabled={baselineLoading || loading}
                      onCheckedChange={(checked) => {
                        setRentMode(checked === true);
                        if (checked) {
                          setIncomeLossMode(false);
                          setIncomeChangeMode(false);
                        }
                        setSimulation(null);
                      }}
                    />
                    Simular troca de aluguel
                  </label>
                  {rentMode && (
                    <div className="space-y-2">
                      <p className="text-sm text-muted-foreground">
                        Inclua o aluguel atual nas despesas acima. Vou trocar só
                        esse valor pelo novo.
                      </p>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-2">
                          <Label htmlFor="capacity-current-rent">
                            Aluguel atual
                          </Label>
                          <Input
                            ref={currentRentInputRef}
                            id="capacity-current-rent"
                            type="text"
                            inputMode="decimal"
                            placeholder="R$ 0,00"
                            value={formatInputCents(currentRentCents)}
                            disabled={baselineLoading || loading}
                            onChange={(event) =>
                              handleAmountChange(
                                event.target.value,
                                event.target.selectionStart,
                                event.target.selectionEnd,
                                event.target.selectionDirection,
                                currentRentSelectionRef,
                                setCurrentRentCents,
                              )
                            }
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="capacity-new-rent">
                            Aluguel novo
                          </Label>
                          <Input
                            ref={newRentInputRef}
                            id="capacity-new-rent"
                            type="text"
                            inputMode="decimal"
                            placeholder="R$ 0,00"
                            value={formatInputCents(newRentCents)}
                            disabled={baselineLoading || loading}
                            onChange={(event) =>
                              handleAmountChange(
                                event.target.value,
                                event.target.selectionStart,
                                event.target.selectionEnd,
                                event.target.selectionDirection,
                                newRentSelectionRef,
                                setNewRentCents,
                              )
                            }
                          />
                        </div>
                      </div>
                      {rent.status === "current_not_in_expenses" && (
                        <p role="alert" className="text-sm text-status-danger">
                          O aluguel atual não pode ser maior do que as despesas
                          do mês.
                        </p>
                      )}
                      {rent.status === "too_large" && (
                        <p role="alert" className="text-sm text-status-danger">
                          Use valores e um total de despesas de até R$
                          999.999.999.999,99.
                        </p>
                      )}
                      {rent.status === "ready" && (
                        <p className="text-sm" aria-live="polite">
                          Diferença nas despesas por mês:{" "}
                          <strong>{formatCurrencyCents(rent.delta)}</strong>
                        </p>
                      )}
                    </div>
                  )}
                </div>
                <div className="space-y-3 rounded-lg border p-3">
                  <label className="flex min-h-8 items-center gap-2 text-sm font-medium">
                    <Checkbox
                      checked={incomeLossMode}
                      disabled={baselineLoading || loading}
                      onCheckedChange={(checked) => {
                        setIncomeLossMode(checked === true);
                        if (checked) {
                          setRentMode(false);
                          setIncomeChangeMode(false);
                        }
                        setSimulation(null);
                      }}
                    />
                    Simular perda de renda
                  </label>
                  {incomeLossMode && (
                    <div className="space-y-2">
                      <p className="text-sm text-muted-foreground">
                        Inclua essa fonte na renda do mês acima. O simulador vai
                        retirar apenas o valor abaixo.
                      </p>
                      <Label htmlFor="capacity-income-loss">
                        Renda que deixaria de entrar
                      </Label>
                      <Input
                        ref={lostIncomeInputRef}
                        id="capacity-income-loss"
                        type="text"
                        inputMode="decimal"
                        placeholder="R$ 0,00"
                        value={formatInputCents(lostIncomeCents)}
                        disabled={baselineLoading || loading}
                        aria-invalid={lossTooHigh || lostIncomeInvalid}
                        onChange={(event) =>
                          handleAmountChange(
                            event.target.value,
                            event.target.selectionStart,
                            event.target.selectionEnd,
                            event.target.selectionDirection,
                            lostIncomeSelectionRef,
                            setLostIncomeCents,
                          )
                        }
                      />
                      {lostIncomeInvalid && (
                        <p role="alert" className="text-sm text-status-danger">
                          Informe uma perda de até R$ 999.999.999.999,99.
                        </p>
                      )}
                      {lossTooHigh && (
                        <p role="alert" className="text-sm text-status-danger">
                          O valor retirado não pode ser maior que a renda do
                          mês.
                        </p>
                      )}
                      {simulationIncomeCents !== null &&
                        lostIncomeCents !== null && (
                          <p className="text-sm" aria-live="polite">
                            Renda restante:{" "}
                            <strong>
                              {formatCurrencyCents(simulationIncomeCents)}
                            </strong>
                            . Redução de {formatCurrencyCents(lostIncomeCents)}{" "}
                            no mês.
                          </p>
                        )}
                    </div>
                  )}
                  <label className="flex min-h-8 items-center gap-2 text-sm font-medium">
                    <Checkbox
                      checked={incomeChangeMode}
                      disabled={baselineLoading || loading}
                      onCheckedChange={(checked) => {
                        setIncomeChangeMode(checked === true);
                        if (checked) {
                          setRentMode(false);
                          setIncomeLossMode(false);
                        }
                        setSimulation(null);
                      }}
                    />
                    Simular nova renda
                  </label>
                  {incomeChangeMode && (
                    <div className="space-y-2">
                      <Label htmlFor="capacity-new-income">
                        Nova renda mensal
                      </Label>
                      <Input
                        ref={newIncomeInputRef}
                        id="capacity-new-income"
                        type="text"
                        inputMode="decimal"
                        placeholder="R$ 0,00"
                        value={formatInputCents(newIncomeCents)}
                        disabled={baselineLoading || loading}
                        aria-invalid={newIncomeInvalid}
                        aria-describedby={
                          newIncomeInvalid
                            ? "capacity-new-income-error"
                            : undefined
                        }
                        onChange={(event) =>
                          handleAmountChange(
                            event.target.value,
                            event.target.selectionStart,
                            event.target.selectionEnd,
                            event.target.selectionDirection,
                            newIncomeSelectionRef,
                            setNewIncomeCents,
                          )
                        }
                      />
                      {newIncomeInvalid && (
                        <p
                          id="capacity-new-income-error"
                          role="alert"
                          className="text-sm text-status-danger"
                        >
                          Informe uma renda de até R$ 999.999.999.999,99.
                        </p>
                      )}
                      {incomeCents === null && (
                        <p className="text-sm text-muted-foreground">
                          Informe também a renda do mês acima para comparar.
                        </p>
                      )}
                      {incomeChangeDelta !== null && (
                        <p className="text-sm" aria-live="polite">
                          Diferença em relação à renda informada:{" "}
                          <strong>
                            {formatCurrencyCents(incomeChangeDelta)}
                          </strong>
                        </p>
                      )}
                    </div>
                  )}
                </div>
                <Button
                  onClick={() =>
                    void simulate(
                      simulationIncomeCents!,
                      simulationExpenseCents!,
                    )
                  }
                  disabled={
                    baselineLoading ||
                    loading ||
                    incomeInvalid ||
                    expensesInvalid ||
                    simulationIncomeCents === null ||
                    simulationExpenseCents === null
                  }
                >
                  {baselineLoading
                    ? "Carregando valores…"
                    : loading
                      ? "Calculando…"
                      : "Simular"}
                </Button>
                {currentSimulation && (
                  <div
                    className="space-y-2 rounded-lg border bg-muted/30 p-4"
                    aria-live="polite"
                  >
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <p className="text-xs text-muted-foreground">
                          Saldo previsto antes da simulação
                        </p>
                        <p className="font-semibold tabular-nums">
                          {currentSimulation.baseBalanceCents === null
                            ? "Sem dados suficientes"
                            : formatCurrencyCents(
                                currentSimulation.baseBalanceCents,
                              )}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">
                          {currentSimulation.baseBalanceCents === null
                            ? "Saldo do cenário informado"
                            : "Saldo com esses valores"}
                        </p>
                        <p
                          className={`font-semibold tabular-nums ${currentSimulation.status === "negative" ? "text-status-danger" : ""}`}
                        >
                          {currentSimulation.simulatedBalanceCents === null
                            ? "Não disponível"
                            : formatCurrencyCents(
                                currentSimulation.simulatedBalanceCents,
                              )}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">
                          Base do cálculo
                        </p>
                        <p className="font-medium">
                          {currentSimulation.completeness === "no_data"
                            ? "Sem valores registrados"
                            : currentSimulation.baseBalanceCents === null
                              ? "Previsão incompleta"
                              : month === monthNow()
                                ? "Previsões + realizados sem previsão"
                                : "Somente valores previstos"}
                        </p>
                      </div>
                    </div>
                    {currentSimulation.status === "unavailable" && (
                      <p className="text-sm text-muted-foreground">
                        Informe renda e despesas para calcular o saldo. Valores
                        sem base conhecida não são presumidos como zero.
                      </p>
                    )}
                    {currentSimulation.status === "negative" && (
                      <p className="text-sm text-status-danger">
                        Nesse cenário, as despesas superam a renda informada.
                      </p>
                    )}
                    {!incomeLossMode &&
                      !incomeChangeMode &&
                      currentSimulation.baseBalanceCents !== null &&
                      currentSimulation.canSimulateStrategy &&
                      currentSimulation.simulatedBalanceCents && (
                        <Button asChild variant="link" className="h-auto p-0">
                          <Link
                            href={`/estrategia?aporteCents=${currentSimulation.simulatedBalanceCents}`}
                          >
                            Levar este valor para simular na Estratégia
                          </Link>
                        </Button>
                      )}
                  </div>
                )}
              </>
            )}
          </div>
        </CollapsibleContent>
      </section>
    </Collapsible>
  );
}

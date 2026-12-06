"use client";

import { ArrowRight, ChevronDown, Info, PiggyBank, Target } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import {
  ReserveAchievement,
  useReserveAchievementFrame,
} from "@/components/achievements/achievement-host";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { decimalToCents } from "@/lib/portfolio-money";
import { isValidValuationDate } from "@/lib/valuation-date";
import { formatCurrency } from "@/lib/utils";
import type { PortfolioObjective } from "./portfolio-objective-card";
import {
  PortfolioObjectiveBalanceTracking,
  type ObjectiveBalanceTrackingData,
} from "./portfolio-objective-balance-tracking";

function formatDisplayDate(value: string) {
  const [year, month, day] = value.split("-");
  return year && month && day ? `${day}/${month}/${year}` : value;
}

const maxMonthlyCents = 100_000_000_000_000n;

function parseMonthlyContribution(value: string) {
  const trimmed = value.trim();
  if (!/^(?:\d{1,13}|\d{1,3}(?:\.\d{3}){1,4})(?:,\d{1,2})?$/.test(trimmed)) {
    return null;
  }
  const cents = decimalToCents(trimmed.replaceAll(".", "").replace(",", "."));
  return cents !== null && cents > 0n && cents <= maxMonthlyCents
    ? cents
    : null;
}

function ObjectiveTimeline({ objective }: { objective: PortfolioObjective }) {
  const id = useId();
  const [monthlyInput, setMonthlyInput] = useState("");
  const tracking = objective.balanceTracking;
  const observedOn = tracking?.observedOn ?? "";
  const target = decimalToCents(objective.targetAmount);
  const observed =
    tracking &&
    /^\d{1,15}$/.test(tracking.observedAmountCents) &&
    isValidValuationDate(observedOn)
      ? BigInt(tracking.observedAmountCents)
      : null;
  const remaining =
    target !== null && target > 0n && observed !== null
      ? target - observed
      : null;
  const contribution = parseMonthlyContribution(monthlyInput);
  const invalid = monthlyInput.trim() !== "" && contribution === null;
  const months =
    remaining !== null && remaining > 0n && contribution !== null
      ? (remaining + contribution - 1n) / contribution
      : null;

  return (
    <Collapsible className="rounded-lg border px-3">
      <CollapsibleTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="group h-11 w-full justify-between px-1 text-sm"
        >
          Simular prazo da meta
          <ChevronDown
            aria-hidden="true"
            className="size-4 transition-transform group-data-[state=open]:rotate-180"
          />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-3 pb-3">
        {remaining === null ? (
          <p className="text-sm text-muted-foreground">
            Para estimar o prazo, defina uma meta e informe o saldo com a data.
          </p>
        ) : remaining <= 0n ? (
          <p className="text-sm">O saldo informado já alcança a meta.</p>
        ) : (
          <>
            <div className="max-w-xs space-y-2">
              <Label htmlFor={id}>Aporte mensal para simular (R$)</Label>
              <Input
                id={id}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                maxLength={22}
                placeholder="Ex.: 250,00"
                value={monthlyInput}
                aria-invalid={invalid || undefined}
                aria-describedby={invalid ? `${id}-error` : undefined}
                onChange={(event) => setMonthlyInput(event.target.value)}
              />
              {invalid && (
                <p id={`${id}-error`} className="text-sm text-destructive">
                  Informe de R$ 0,01 a R$ 1 trilhão, com até duas casas
                  decimais.
                </p>
              )}
            </div>
            <p
              role="status"
              className={months === null ? "sr-only" : "text-sm font-semibold"}
            >
              {months === null
                ? null
                : months === 1n
                  ? "Prazo estimado: 1 mês"
                  : months > 1_200n
                    ? "Prazo estimado: mais de 100 anos"
                    : `Prazo estimado: ${months.toString()} meses`}
            </p>
            <p className="text-xs text-muted-foreground">
              Usa o saldo de {formatDisplayDate(observedOn)} e aportes mensais
              iguais, sem considerar rendimentos. Nada é salvo.
            </p>
          </>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

type Props = {
  objective: PortfolioObjective;
  onEdit: () => void;
  onConfigureReserve: () => void;
  balanceSaving?: boolean;
  onSaveBalance?: (input: {
    objectiveId: string;
    amount: string;
    observedOn: string;
  }) => void;
};

export function PortfolioObjectiveDetail({
  objective,
  onEdit,
  onConfigureReserve,
  balanceSaving = false,
  onSaveBalance = () => {},
}: Props) {
  const isReserve = objective.kind === "RESERVE";
  const frameEnabled = useReserveAchievementFrame();

  return (
    <div className="space-y-4">
      <Card
        className={
          isReserve && frameEnabled
            ? "ring-2 ring-amber-500/55 shadow-[0_0_1.25rem_-0.4rem] shadow-amber-400/45 dark:ring-amber-300/65"
            : undefined
        }
        data-reserve-frame={isReserve && frameEnabled ? "farol" : undefined}
      >
        <CardHeader>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                {isReserve ? (
                  <PiggyBank aria-hidden="true" className="size-5" />
                ) : (
                  <Target aria-hidden="true" className="size-5" />
                )}
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-lg">{objective.name}</CardTitle>
                  <Badge variant={isReserve ? "secondary" : "outline"}>
                    {isReserve
                      ? "Reserva"
                      : objective.purpose === "LONG_TERM_INVESTMENT"
                        ? "Investimento de longo prazo"
                        : objective.purpose === "PERSONAL_GOAL"
                          ? "Objetivo pessoal"
                          : "Classificação pendente"}
                  </Badge>
                </div>
                <p className="text-sm text-muted-foreground">
                  {isReserve
                    ? "Acompanhe o saldo total da Reserva informado no banco."
                    : objective.balanceTracking
                      ? "Acompanhe o saldo informado para este objetivo. Ele não altera os valores da carteira."
                      : "Informe o saldo atual para acompanhar o progresso deste objetivo."}
                </p>
              </div>
            </div>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:justify-end">
              {!isReserve && (
                <Button
                  className="w-full sm:w-auto"
                  type="button"
                  onClick={onEdit}
                >
                  Editar objetivo
                </Button>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-xs text-muted-foreground">
                {objective.balanceTracking
                  ? isReserve
                    ? "Saldo atual da Reserva"
                    : "Saldo informado"
                  : "Saldo informado"}
              </p>
              <p className="text-xl font-semibold tabular-nums">
                {objective.currentValue === null
                  ? "Saldo não informado"
                  : formatCurrency(objective.currentValue)}
              </p>
              {objective.balanceTracking && (
                <p className="text-xs text-muted-foreground">
                  Informado em{" "}
                  {formatDisplayDate(objective.balanceTracking.observedOn)}
                </p>
              )}
            </div>
            <div className="sm:border-l sm:pl-5">
              <p className="text-xs text-muted-foreground">
                {isReserve ? "Meta" : "Meta financeira"}
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <p className="min-w-0 text-xl font-semibold tabular-nums [overflow-wrap:anywhere]">
                  {objective.targetAmount === null
                    ? isReserve
                      ? "Não configurada"
                      : "Sem meta financeira"
                    : formatCurrency(objective.targetAmount)}
                </p>
                {isReserve && (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 shrink-0"
                    onClick={onConfigureReserve}
                  >
                    {objective.targetAmount === null
                      ? "Definir meta"
                      : "Editar meta"}
                  </Button>
                )}
              </div>
              {!isReserve && objective.targetAmount === null && (
                <p className="text-xs text-muted-foreground">
                  Acompanha o saldo informado, sem cálculo de progresso ou meta.
                </p>
              )}
              {objective.remainingAmount !== null && (
                <p className="text-xs text-muted-foreground">
                  {objective.remainingAmount === 0
                    ? "Meta atingida"
                    : `Falta ${formatCurrency(objective.remainingAmount)}`}
                </p>
              )}
            </div>
          </div>
          {objective.progressPercent !== null && (
            <div className="space-y-1.5">
              <Progress
                value={objective.progressPercent}
                aria-label={
                  "Progresso de " +
                  objective.name +
                  ": " +
                  Math.round(objective.progressPercent) +
                  "%"
                }
              />
              <p className="text-xs text-muted-foreground">
                {Math.round(objective.progressPercent)}% da meta
              </p>
            </div>
          )}
          {objective.monthlyPlannedAmount !== null && (
            <p className="flex items-start gap-2 rounded-lg border border-primary/20 bg-primary/5 p-3 text-sm text-muted-foreground">
              <Info
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-primary"
              />
              Aporte mensal planejado por você:{" "}
              {formatCurrency(objective.monthlyPlannedAmount)}. É uma intenção
              pessoal, não uma obrigação.
            </p>
          )}
        </CardContent>
      </Card>
      <PortfolioObjectiveBalanceTracking
        objectiveId={objective.id}
        objectiveName={objective.name}
        isReserve={isReserve}
        tracking={
          (objective.balanceTracking as ObjectiveBalanceTrackingData) ?? null
        }
        saving={balanceSaving}
        onSave={onSaveBalance}
      />
      {isReserve && <ReserveAchievement />}
      {!isReserve && (
        <ObjectiveTimeline key={objective.id} objective={objective} />
      )}
      {!isReserve && (
        <Button asChild variant="outline" className="w-full justify-between">
          <Link
            href={`/planejamento?objective=${encodeURIComponent(objective.id)}`}
          >
            <span>Planejar este objetivo</span>
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </Button>
      )}
    </div>
  );
}

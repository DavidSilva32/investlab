"use client";

import { useId, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PracticeAnswerFeedback } from "./practice-answer-feedback";

const choices = [300, 500, 700] as const;

export function MonthlyBalancePractice() {
  const label = useId();
  const [answer, setAnswer] = useState<(typeof choices)[number] | null>(null);
  const answered = answer !== null;
  return (
    <section aria-labelledby={label} className="space-y-3">
      <h3 id={label} className="font-semibold">
        Quanto sobrou nos registros?
      </h3>
      <dl className="grid grid-cols-1 gap-2 min-[390px]:grid-cols-3">
        <div
          className="rounded-lg border border-border px-3 py-2 data-[used=true]:border-primary/40 data-[used=true]:bg-primary/5"
          data-used={answered}
        >
          <dt className="flex items-center gap-1 text-xs text-muted-foreground">
            <ArrowDownLeft aria-hidden="true" className="size-3.5 shrink-0" />
            Já entrou
          </dt>
          <dd className="pt-1 font-semibold">R$ 1.000</dd>
        </div>
        <div
          className="rounded-lg border border-border px-3 py-2 data-[used=true]:border-primary/40 data-[used=true]:bg-primary/5"
          data-used={answered}
        >
          <dt className="flex items-center gap-1 text-xs text-muted-foreground">
            <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0" />
            Já saiu
          </dt>
          <dd className="pt-1 font-semibold">R$ 700</dd>
        </div>
        <div className="rounded-lg border border-dashed border-border px-3 py-2">
          <dt className="flex items-center gap-1 text-xs text-muted-foreground">
            <CalendarClock aria-hidden="true" className="size-3.5 shrink-0" />A
            receber
          </dt>
          <dd className="pt-1 font-semibold">R$ 200</dd>
          {answered && (
            <dd className="mt-1 text-xs text-muted-foreground">
              Fora da conta por enquanto
            </dd>
          )}
        </div>
      </dl>
      <div
        role="group"
        aria-label="Escolha a resposta"
        className="flex flex-wrap gap-2"
      >
        {choices.map((choice) => (
          <Button
            key={choice}
            type="button"
            aria-pressed={answer === choice}
            variant={answer === choice ? "secondary" : "outline"}
            onClick={() => setAnswer(choice)}
          >
            R$ {choice}
          </Button>
        ))}
      </div>
      <PracticeAnswerFeedback
        outcome={answer === null ? null : answer === 300 ? "correct" : "retry"}
        message={
          answer === 300
            ? "R$ 1.000 menos R$ 700 dá R$ 300. Os R$ 200 ainda não entraram."
            : answer === 500
              ? "Deixe a previsão de fora: os R$ 200 ainda não entraram."
              : "R$ 700 foi o que saiu. Quanto resta do que entrou?"
        }
      />
    </section>
  );
}

"use client";

import { useState, type Ref } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PracticeAnswerFeedback } from "./practice-answer-feedback";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

const costs = [
  { name: "Moradia", amount: "R$ 900" },
  { name: "Alimentação", amount: "R$ 450" },
  { name: "Contas básicas", amount: "R$ 150" },
  { name: "Lazer que pode esperar", amount: "R$ 300", optional: true },
];
const options = ["R$ 900", "R$ 1.500", "R$ 1.800"];

export function ReservePractice({
  open,
  onOpenChange,
  triggerRef,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  triggerRef?: Ref<HTMLButtonElement>;
}) {
  const [answer, setAnswer] = useState<string | null>(null);

  return (
    <Collapsible
      open={open}
      onOpenChange={onOpenChange}
      className="rounded-xl border bg-muted/30"
    >
      <CollapsibleTrigger asChild>
        <Button
          ref={triggerRef}
          variant="ghost"
          type="button"
          className="group min-h-11 w-full justify-between px-3 text-left"
        >
          Praticar com um exemplo
          <ChevronDown
            aria-hidden="true"
            className="size-4 transition-transform group-data-[state=open]:rotate-180"
          />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-3 px-3 pb-3 text-sm">
        <p>Se a renda do Davi parar, o que ele precisa pagar primeiro?</p>
        <dl className="divide-y rounded-lg border bg-background px-2.5">
          {costs.map(({ name, amount, optional }) => (
            <div
              key={name}
              className="flex flex-wrap justify-between gap-x-2 py-1.5 data-[used=true]:font-semibold data-[used=true]:text-primary"
              data-used={answer !== null && !optional}
            >
              <dt>{name}</dt>
              <dd className="font-medium tabular-nums">{amount}</dd>
              {answer !== null && optional && (
                <dd className="basis-full text-xs text-muted-foreground">
                  Fora dos gastos essenciais
                </dd>
              )}
            </div>
          ))}
        </dl>
        <fieldset className="space-y-2">
          <legend className="font-medium">
            Quanto dá um mês só de gastos essenciais?
          </legend>
          <div className="flex flex-wrap gap-2">
            {options.map((amount) => (
              <Button
                key={amount}
                type="button"
                size="sm"
                variant={answer === amount ? "default" : "outline"}
                aria-pressed={answer === amount}
                className="min-h-10"
                onClick={() => setAnswer(amount)}
              >
                {amount}
              </Button>
            ))}
          </div>
        </fieldset>
        <PracticeAnswerFeedback
          outcome={
            answer === null ? null : answer === "R$ 1.500" ? "correct" : "retry"
          }
          message={
            answer === "R$ 1.500"
              ? "R$ 900 + R$ 450 + R$ 150 = R$ 1.500 para um mês."
              : answer === "R$ 1.800"
                ? "Esse total inclui lazer. O que fica se você tirar os R$ 300?"
                : "R$ 900 cobre só a moradia. Tente somar alimentação e contas básicas também."
          }
        />
        <p className="text-muted-foreground">
          Num imprevisto, o dinheiro precisa estar acessível. A meta depende das
          suas despesas e de quão previsível é sua renda.
        </p>
      </CollapsibleContent>
    </Collapsible>
  );
}

"use client";

import { useCallback, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  MessageCircle,
  ShoppingBasket,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const demoIncome = 5_000;
const demoExpenses = 4_200;
const demoPurchase = 100;
const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  maximumFractionDigits: 0,
});
const money = (value: number) => currency.format(value).replace("\u00a0", " ");

export function FinancialDemoTour() {
  const [step, setStep] = useState("month");
  const [showAnswer, setShowAnswer] = useState(false);
  const [purchaseAdded, setPurchaseAdded] = useState(false);
  const advanceFocus = useRef<"reserve" | "assistant" | null>(null);
  const focusNextAction = useCallback((node: HTMLButtonElement | null) => {
    if (node && node.dataset.demoStep === advanceFocus.current) {
      advanceFocus.current = null;
      node.focus();
    }
  }, []);

  function advanceTo(next: "reserve" | "assistant") {
    advanceFocus.current = next;
    setStep(next);
  }

  const expenses = demoExpenses + (purchaseAdded ? demoPurchase : 0);
  const leftover = demoIncome - expenses;

  return (
    <section
      id="visita-financeira"
      aria-labelledby="financial-tour-title"
      className="mt-7 scroll-mt-4"
    >
      <Card className="rounded-2xl border-primary/15 bg-card shadow-md shadow-primary/5">
        <CardContent className="p-4 sm:p-6">
          <div className="mb-5">
            <p className="text-xs font-semibold tracking-wide text-primary uppercase">
              Visita guiada · exemplo fictício
            </p>
            <h2
              id="financial-tour-title"
              className="mt-2 text-2xl font-semibold tracking-tight text-foreground"
            >
              Do mês à carteira, em três passos
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Lance um gasto de exemplo, acompanhe uma meta e experimente uma
              pergunta. Seus dados não são usados.
            </p>
          </div>
          <Tabs value={step} onValueChange={setStep}>
            <TabsList
              aria-label="Passos da visita guiada"
              className="grid h-auto w-full grid-cols-3 rounded-xl p-1 sm:max-w-xl"
            >
              <TabsTrigger value="month" className="min-h-11 px-2">
                1. Meu mês
              </TabsTrigger>
              <TabsTrigger value="reserve" className="min-h-11 px-2">
                2. Reserva
              </TabsTrigger>
              <TabsTrigger value="assistant" className="min-h-11 px-2">
                3. Assistente
              </TabsTrigger>
            </TabsList>
            <TabsContent value="month" className="mt-4">
              <div className="rounded-xl border border-border bg-muted/25 p-4">
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div>
                    <dt className="text-sm text-muted-foreground">Entradas</dt>
                    <dd className="mt-1 font-semibold tabular-nums">
                      {money(demoIncome)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-muted-foreground">Saídas</dt>
                    <dd className="mt-1 font-semibold tabular-nums">
                      {money(expenses)}
                    </dd>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <dt className="text-sm text-muted-foreground">
                      Resultado do mês
                    </dt>
                    <dd className="mt-1 font-semibold text-primary tabular-nums">
                      {money(leftover)}
                    </dd>
                  </div>
                </dl>
                <p className="mt-3 text-sm text-muted-foreground">
                  Esse resultado é a diferença entre as entradas e as saídas
                  registradas, não o saldo do banco.
                </p>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  type="button"
                  className="h-auto min-h-11 max-w-full text-left whitespace-normal"
                  onClick={() => setPurchaseAdded((added) => !added)}
                >
                  <ShoppingBasket aria-hidden="true" />
                  {purchaseAdded
                    ? "Desfazer compra de exemplo"
                    : "Adicionar compra de mercado (R$ 100)"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => advanceTo("reserve")}
                >
                  Ver a reserva <ArrowRight aria-hidden="true" />
                </Button>
              </div>
              <p className="sr-only" role="status">
                Sobra no mês de exemplo: {money(leftover)}.
              </p>
            </TabsContent>
            <TabsContent value="reserve" className="mt-4">
              <div className="rounded-xl border border-border bg-muted/25 p-4">
                <p className="font-semibold text-foreground">
                  Reserva de emergência
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  R$ 7.500 de R$ 10.000 no exemplo
                </p>
                <Progress
                  value={75}
                  aria-label="Progresso da reserva fictícia"
                  className="mt-3"
                />
                <p className="mt-2 text-sm font-medium text-primary">
                  75% da meta · faltam R$ 2.500
                </p>
              </div>
              <Button
                type="button"
                className="mt-4 min-h-11"
                ref={focusNextAction}
                data-demo-step="reserve"
                onClick={() => advanceTo("assistant")}
              >
                Experimentar o assistente <ArrowRight aria-hidden="true" />
              </Button>
            </TabsContent>
            <TabsContent value="assistant" className="mt-4">
              <p className="text-sm text-muted-foreground">
                Escolha a pergunta para ver uma resposta de exemplo.
              </p>
              <Button
                type="button"
                variant="outline"
                ref={focusNextAction}
                data-demo-step="assistant"
                aria-expanded={showAnswer}
                aria-controls="financial-tour-answer"
                onClick={() => setShowAnswer(true)}
                className="mt-3 h-auto min-h-11 max-w-full text-left whitespace-normal"
              >
                <MessageCircle aria-hidden="true" />
                Onde está a maior parte da minha carteira?
              </Button>
              <div id="financial-tour-answer" aria-live="polite">
                {showAnswer && (
                  <div className="mt-3 rounded-xl border border-primary/15 bg-primary/5 p-4">
                    <p className="text-sm leading-6 text-foreground">
                      Na carteira fictícia inicial, a maior parte está em
                      <strong> renda fixa: 40% dos R$ 46.000</strong>. Esse
                      percentual descreve o exemplo, não indica onde investir.
                    </p>
                    <Button asChild variant="link" className="mt-2 px-0">
                      <a href="#explorar-demonstracao">
                        Explorar a carteira de exemplo
                        <ArrowDown aria-hidden="true" />
                      </a>
                    </Button>
                  </div>
                )}
              </div>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </section>
  );
}

"use client";

import { type FormEvent, useCallback, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  MessageCircle,
  ShoppingBasket,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const demoIncome = 5_000;
const demoPurchase = 100;
const spendingCategories = [
  { name: "Moradia", amount: 1_800, bar: "bg-primary" },
  { name: "Alimentação", amount: 1_250, bar: "bg-emerald-600" },
  { name: "Transporte", amount: 650, bar: "bg-sky-600" },
  { name: "Outros", amount: 500, bar: "bg-violet-600" },
] as const;
const demoExpenses = spendingCategories.reduce(
  (sum, item) => sum + item.amount,
  0,
);
type ExpenseCategory = (typeof spendingCategories)[number]["name"];
type DemoExpense = { name: string; cents: number; category: ExpenseCategory };

function parseDemoAmount(value: string): number | null {
  const normalized = value.trim().replace(",", ".");
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(normalized)) return null;
  const cents = Math.round(Number(normalized) * 100);
  return cents > 0 ? cents : null;
}
const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  maximumFractionDigits: 0,
});
const money = (value: number) => currency.format(value).replace("\u00a0", " ");
const preciseCurrency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const formatMoney = (value: number) =>
  Number.isInteger(value)
    ? money(value)
    : preciseCurrency.format(value).replace("\u00a0", " ");

export function FinancialDemoTour() {
  const [step, setStep] = useState("month");
  const [showAnswer, setShowAnswer] = useState(false);
  const [purchaseAdded, setPurchaseAdded] = useState(false);
  const [customExpense, setCustomExpense] = useState<DemoExpense | null>(null);
  const [expenseName, setExpenseName] = useState("");
  const [expenseValue, setExpenseValue] = useState("");
  const [expenseCategory, setExpenseCategory] =
    useState<ExpenseCategory>("Alimentação");
  const [expenseError, setExpenseError] = useState<string | null>(null);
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

  function saveExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = expenseName.trim();
    const cents = parseDemoAmount(expenseValue);
    if (!name || cents === null) {
      setExpenseError("Informe um nome e um valor maior que zero, como 74,90.");
      return;
    }
    setCustomExpense({ name, cents, category: expenseCategory });
    setExpenseError(null);
  }

  function removeExpense() {
    setCustomExpense(null);
    setExpenseName("");
    setExpenseValue("");
    setExpenseCategory("Alimentação");
    setExpenseError(null);
  }

  const expensesInCents =
    demoExpenses * 100 +
    (purchaseAdded ? demoPurchase * 100 : 0) +
    (customExpense?.cents ?? 0);
  const expenses = expensesInCents / 100;
  const leftover = (demoIncome * 100 - expensesInCents) / 100;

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
              Visita guiada
            </p>
            <h2
              id="financial-tour-title"
              className="mt-2 text-2xl font-semibold tracking-tight text-foreground"
            >
              Do mês à carteira, em três passos
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Lance um gasto, acompanhe uma meta e experimente uma pergunta.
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
                      {formatMoney(expenses)}
                    </dd>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <dt className="text-sm text-muted-foreground">
                      Resultado do mês
                    </dt>
                    <dd
                      className={`mt-1 font-semibold tabular-nums ${leftover < 0 ? "text-destructive" : "text-primary"}`}
                    >
                      {formatMoney(leftover)}
                    </dd>
                  </div>
                </dl>
                <p className="mt-3 text-sm text-muted-foreground">
                  Entradas menos saídas registradas. Não é saldo bancário.
                </p>
              </div>
              <div className="mt-4 grid gap-4 lg:grid-cols-2">
                <form
                  aria-labelledby="demo-expense-title"
                  className="min-w-0 space-y-3 rounded-xl border border-border bg-card p-4"
                  onSubmit={saveExpense}
                  noValidate
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-1">
                    <h3 id="demo-expense-title" className="font-semibold">
                      Seu gasto na demonstração
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Nada é salvo
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="demo-expense-name">Nome do gasto</Label>
                    <Input
                      id="demo-expense-name"
                      className="min-h-11"
                      autoComplete="off"
                      maxLength={56}
                      placeholder="Ex.: Farmácia"
                      required
                      value={expenseName}
                      onChange={(event) => setExpenseName(event.target.value)}
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-[1fr_1.25fr]">
                    <div className="min-w-0 space-y-1.5">
                      <Label htmlFor="demo-expense-value">Valor (R$)</Label>
                      <Input
                        id="demo-expense-value"
                        className="min-h-11"
                        autoComplete="off"
                        inputMode="decimal"
                        maxLength={9}
                        placeholder="Ex.: 74,90"
                        required
                        value={expenseValue}
                        onChange={(event) =>
                          setExpenseValue(event.target.value)
                        }
                      />
                    </div>
                    <div className="min-w-0 space-y-1.5">
                      <Label htmlFor="demo-expense-category">Categoria</Label>
                      <Select
                        value={expenseCategory}
                        onValueChange={(value) =>
                          setExpenseCategory(value as ExpenseCategory)
                        }
                      >
                        <SelectTrigger
                          id="demo-expense-category"
                          className="min-h-11"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {spendingCategories.map(({ name }) => (
                            <SelectItem key={name} value={name}>
                              {name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  {expenseError && (
                    <p role="alert" className="text-sm text-destructive">
                      {expenseError}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" className="min-h-11">
                      {customExpense ? "Atualizar gasto" : "Adicionar gasto"}
                    </Button>
                    {customExpense && (
                      <Button
                        type="button"
                        variant="ghost"
                        className="min-h-11"
                        onClick={removeExpense}
                      >
                        Remover gasto
                      </Button>
                    )}
                  </div>
                </form>
                <div className="min-w-0 rounded-xl border border-border bg-card p-4">
                  <h3 className="font-semibold">Para onde foi o dinheiro?</h3>
                  <ul
                    aria-label="Gastos por categoria"
                    className="mt-4 space-y-3"
                  >
                    {spendingCategories.map(({ name, amount, bar }) => {
                      const total =
                        amount +
                        (name === "Alimentação" && purchaseAdded
                          ? demoPurchase
                          : 0) +
                        (name === customExpense?.category
                          ? customExpense.cents / 100
                          : 0);

                      return (
                        <li key={name}>
                          <div className="flex flex-wrap justify-between gap-x-2 gap-y-0.5 text-sm">
                            <span>{name}</span>
                            <span className="font-medium tabular-nums">
                              {formatMoney(total)}
                            </span>
                          </div>
                          <div
                            aria-hidden="true"
                            className="mt-1.5 h-2 rounded-full bg-muted"
                          >
                            <div
                              className={`h-full rounded-full ${bar} motion-safe:transition-[width] motion-safe:duration-300`}
                              style={{ width: `${(total / expenses) * 100}%` }}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  {customExpense && (
                    <p className="mt-4 break-words rounded-md border border-primary/15 bg-primary/5 p-2.5 text-sm">
                      <strong>{customExpense.name}</strong> ·{" "}
                      {customExpense.category} ·{" "}
                      {formatMoney(customExpense.cents / 100)}
                    </p>
                  )}
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="h-auto min-h-11 max-w-full text-left whitespace-normal"
                  onClick={() => setPurchaseAdded((added) => !added)}
                >
                  <ShoppingBasket aria-hidden="true" />
                  {purchaseAdded
                    ? "Desfazer compra"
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
                {leftover < 0 ? "Faltam no mês:" : "Sobra no mês:"}{" "}
                {formatMoney(Math.abs(leftover))}.
              </p>
            </TabsContent>
            <TabsContent value="reserve" className="mt-4">
              <div className="rounded-xl border border-border bg-muted/25 p-4">
                <p className="font-semibold text-foreground">
                  Reserva de emergência
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  R$ 7.500 de R$ 10.000
                </p>
                <Progress
                  value={75}
                  aria-label="Progresso da reserva"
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
                Escolha a pergunta para ver a resposta.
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
                      Na carteira inicial, a maior parte está em
                      <strong> renda fixa: 40% dos R$ 46.000</strong>.
                    </p>
                    <Button asChild variant="link" className="mt-2 px-0">
                      <a href="#explorar-demonstracao">
                        Explorar a carteira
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

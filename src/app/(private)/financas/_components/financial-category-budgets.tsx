"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { apiRequest } from "@/lib/api-client";
import { decimalToCents, formatCurrencyCents } from "@/lib/portfolio-money";
import { queryKeys } from "@/lib/query-keys";

type Category = { id: string; kind: string; name: string; active: boolean };
type Expense = { categoryId: string; amount: string };
type Budget = { categoryId: string; amount: string };
type Draft = { categoryId: string; amount: string; editing: boolean };
const endpoint = "/api/financial-categories/budgets";

function normalizedLimit(input: string) {
  const value = input.trim();
  const ungrouped = /^\d{1,12}([,.]\d{1,2})?$/.test(value)
    ? value
    : /^\d{1,3}(\.\d{3}){1,3}(,\d{1,2})?$/.test(value)
      ? value.replace(/\./g, "")
      : "";
  if (!ungrouped) return null;
  const [whole, fraction = ""] = ungrouped.replace(",", ".").split(".");
  const amount = `${whole}.${fraction.padEnd(2, "0")}`;
  return decimalToCents(amount)! > 0n ? amount : null;
}

export function FinancialCategoryBudgets({
  month,
  monthLabel,
  categories,
  expenses,
  loadingOverview = false,
}: {
  month: string;
  loadingOverview?: boolean;
  monthLabel: string;
  categories: Category[];
  expenses: Expense[];
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [validation, setValidation] = useState<string | null>(null);
  const client = useQueryClient();
  const key = [...queryKeys.finances.all, "category-budgets", month] as const;
  const query = useQuery({
    queryKey: key,
    queryFn: () =>
      apiRequest<{ budgets: Budget[] }>(
        `${endpoint}?month=${month}`,
        { cache: "no-store" },
        "Não foi possível carregar os limites.",
      ),
    retry: false,
    enabled: !loadingOverview,
  });
  const loading = loadingOverview || query.isPending;
  const budgets = query.data?.budgets ?? [];
  const nameById = new Map(categories.map(({ id, name }) => [id, name]));
  const byCategory = new Map(
    expenses.map(({ categoryId, amount }) => [
      categoryId,
      decimalToCents(amount) ?? 0n,
    ]),
  );
  const available = categories.filter(
    (category) =>
      category.active &&
      category.kind === "EXPENSE" &&
      !budgets.some(({ categoryId }) => categoryId === category.id),
  );
  const mutation = useMutation({
    mutationFn: ({
      categoryId,
      amount,
    }: {
      categoryId: string;
      amount?: string;
    }) =>
      apiRequest(
        endpoint,
        {
          method: amount === undefined ? "DELETE" : "PUT",
          body: JSON.stringify({
            month,
            categoryId,
            ...(amount === undefined ? {} : { amount }),
          }),
        },
        "Não foi possível alterar o limite.",
      ),
    onSuccess: async () => {
      setDraft(null);
      await client.invalidateQueries({ queryKey: key, exact: true });
    },
  });

  function start(next: Draft) {
    mutation.reset();
    setValidation(null);
    setDraft(next);
  }

  function save(event: FormEvent<HTMLFormElement>, draft: Draft) {
    event.preventDefault();
    if (mutation.isPending) return;
    const amount = normalizedLimit(draft.amount);
    if (!draft.categoryId || amount === null) {
      setValidation(
        !draft.categoryId
          ? "Escolha uma categoria."
          : "Digite um valor maior que zero.",
      );
      return;
    }
    setValidation(null);
    mutation.mutate({ categoryId: draft.categoryId, amount });
  }

  const ordered = [...budgets].sort((a, b) =>
    (nameById.get(a.categoryId) ?? "").localeCompare(
      nameById.get(b.categoryId) ?? "",
      "pt-BR",
    ),
  );
  return (
    <Card>
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="font-semibold">Limites por categoria</h2>
          <p className="text-sm text-muted-foreground capitalize">
            {monthLabel}
          </p>
        </div>
        {!loading && !query.isError && available.length > 0 && (
          <Button
            type="button"
            onClick={() =>
              start({ categoryId: "", amount: "", editing: false })
            }
          >
            Definir limite
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {loading ? (
          <p role="status" className="text-sm text-muted-foreground">
            Carregando limites…
          </p>
        ) : query.isError ? (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert" className="text-sm text-muted-foreground">
              Não foi possível carregar os limites.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void query.refetch()}
            >
              Tentar novamente
            </Button>
          </div>
        ) : ordered.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {available.length
              ? "Nenhum limite definido para este mês."
              : "Cadastre uma categoria de despesa para definir um limite."}
          </p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              Só entram gastos registrados neste mês.
            </p>
            <ul
              aria-label="Limites definidos"
              className="grid gap-3 sm:grid-cols-2"
            >
              {ordered.map(({ categoryId, amount }) => {
                const limit = decimalToCents(amount)!;
                const spent = byCategory.get(categoryId) ?? 0n;
                const remaining = limit - spent;
                const fill =
                  spent <= 0n
                    ? 0
                    : spent >= limit
                      ? 100
                      : Number((spent * 1000n) / limit) / 10;
                const name = nameById.get(categoryId) ?? "Categoria";
                return (
                  <li
                    key={categoryId}
                    className="min-w-0 space-y-2 rounded-lg border p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="break-words font-medium">{name}</h3>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        aria-label={`Editar limite de ${name}`}
                        onClick={() =>
                          start({
                            categoryId,
                            amount: amount.replace(".", ","),
                            editing: true,
                          })
                        }
                      >
                        Editar
                      </Button>
                    </div>
                    <p className="text-sm tabular-nums">
                      {formatCurrencyCents(spent)} gastos de{" "}
                      {formatCurrencyCents(limit)}
                    </p>
                    <Progress
                      value={fill}
                      aria-label={`Gasto registrado em ${name}`}
                    />
                    <p className="text-sm font-medium tabular-nums">
                      {remaining < 0n
                        ? `Passou ${formatCurrencyCents(-remaining)} do limite`
                        : remaining === 0n
                          ? "Limite atingido"
                          : `Restam ${formatCurrencyCents(remaining)}`}
                    </p>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </CardContent>

      <Dialog open={draft !== null} onOpenChange={() => setDraft(null)}>
        <DialogContent>
          {draft && (
            <form
              onSubmit={(event) => save(event, draft)}
              className="space-y-4"
            >
              <DialogHeader>
                <DialogTitle>
                  {draft.editing ? "Editar limite" : "Definir limite"}
                </DialogTitle>
                <DialogDescription>{monthLabel}</DialogDescription>
              </DialogHeader>
              {draft.editing ? (
                <p className="text-sm">
                  {nameById.get(draft.categoryId) ?? "Categoria"}
                </p>
              ) : (
                <div className="space-y-2">
                  <Label htmlFor="budget-category">Categoria</Label>
                  <Select
                    value={draft.categoryId}
                    onValueChange={(categoryId) => {
                      setDraft({ ...draft, categoryId });
                      setValidation(null);
                    }}
                  >
                    <SelectTrigger id="budget-category">
                      <SelectValue placeholder="Escolha uma categoria" />
                    </SelectTrigger>
                    <SelectContent>
                      {available.map(({ id, name }) => (
                        <SelectItem key={id} value={id}>
                          {name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="budget-amount">Limite (R$)</Label>
                <Input
                  id="budget-amount"
                  inputMode="decimal"
                  placeholder="Ex.: 300,00"
                  maxLength={18}
                  value={draft.amount}
                  onChange={(event) => {
                    setDraft({ ...draft, amount: event.target.value });
                    setValidation(null);
                  }}
                />
              </div>
              {validation && (
                <p role="alert" className="text-sm text-destructive">
                  {validation}
                </p>
              )}
              {mutation.error && (
                <p role="alert" className="text-sm text-destructive">
                  {mutation.error.message}
                </p>
              )}
              <DialogFooter>
                {draft.editing && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={mutation.isPending}
                    onClick={() => {
                      setValidation(null);
                      mutation.mutate({ categoryId: draft.categoryId });
                    }}
                  >
                    Remover limite
                  </Button>
                )}
                <Button type="submit" disabled={mutation.isPending}>
                  {mutation.isPending ? "Salvando…" : "Salvar limite"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

"use client";

import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiRequest } from "@/lib/api-client";
import { formatAmountInput } from "@/lib/currency-input";
import {
  contributionMonthLabel,
  isContributionAmount,
  isContributionMonthEditable,
  type MonthlyContribution,
} from "@/lib/monthly-contribution";
import { formatCurrencyCents } from "@/lib/portfolio-money";
import { queryKeys } from "@/lib/query-keys";

type Result = { contribution: MonthlyContribution | null };
const path = "/api/finance-review/contribution";
const loadError = "Não foi possível consultar o aporte.";

function useContribution(month: string, owner: string) {
  const queryKey = [
    ...queryKeys.finances.all,
    "month-contribution",
    owner,
    month,
  ];
  const headers = { "x-finance-expected-owner": owner };
  const query = useQuery({
    queryKey,
    queryFn: () =>
      apiRequest<Result>(
        path + "?month=" + encodeURIComponent(month),
        { headers },
        loadError,
      ),
  });
  return { query, queryKey, headers };
}

export function ContributionReviewLine({
  month,
  owner,
}: {
  month: string;
  owner: string;
}) {
  const { query } = useContribution(month, owner);
  const value = query.data?.contribution;
  return (
    <p className="text-sm text-muted-foreground">
      Aporte do mês:{" "}
      {query.isPending
        ? "Carregando…"
        : query.isError
          ? "Não foi possível consultar."
          : value
            ? formatCurrencyCents(value.amountCents) + " · informado por você"
            : "Não informado"}
    </p>
  );
}

export function MonthlyContributionRow({
  month,
  owner,
}: {
  month: string;
  owner: string;
}) {
  const client = useQueryClient();
  const { query, queryKey, headers } = useContribution(month, owner);
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const value = query.data?.contribution;
  const editable = isContributionMonthEditable(month);

  function setDialog(next: boolean) {
    if (saving) return;
    if (next) {
      setAmount(value ? formatAmountInput(value.amountCents) : "");
      setError("");
    }
    setOpen(next);
  }

  async function save(cents: string) {
    if (!isContributionAmount(cents)) {
      setError("Informe o total em reais ou escolha Não aportei.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const result = await apiRequest<Result>(
        path,
        {
          method: "PUT",
          headers,
          body: JSON.stringify({ month, amountCents: cents }),
        },
        "Não foi possível salvar o aporte.",
      );
      client.setQueryData(queryKey, result);
      setOpen(false);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível salvar o aporte.",
      );
    } finally {
      setSaving(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void save(amount.replace(/\D/g, "").replace(/^0+(?=\d)/, ""));
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-y py-2">
      <div className="min-w-0">
        <p className="text-sm font-medium">Aporte do mês</p>
        <p
          className="break-words text-xs text-muted-foreground"
          aria-live="polite"
        >
          {query.isPending
            ? "Carregando…"
            : query.isError
              ? loadError
              : value
                ? formatCurrencyCents(value.amountCents) +
                  " · informado por você"
                : "Não informado"}
        </p>
      </div>
      {query.isError ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="min-h-11"
          onClick={() => void query.refetch()}
        >
          Tentar novamente
        </Button>
      ) : (
        editable &&
        query.isSuccess && (
          <Dialog open={open} onOpenChange={setDialog}>
            <DialogTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-11"
              >
                {value ? "Editar aporte" : "Registrar aporte"}
              </Button>
            </DialogTrigger>
            <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
              <DialogHeader>
                <DialogTitle>
                  Aporte de {contributionMonthLabel(month)}
                </DialogTitle>
                <DialogDescription>
                  Informe o total de dinheiro novo que você investiu no mês. Não
                  inclua rendimentos ou transferências entre investimentos.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={submit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="monthly-contribution-amount">
                    Total do mês em reais
                  </Label>
                  <Input
                    id="monthly-contribution-amount"
                    inputMode="numeric"
                    autoComplete="off"
                    autoFocus
                    value={amount}
                    aria-invalid={Boolean(error)}
                    aria-describedby={
                      error
                        ? "monthly-contribution-error"
                        : "monthly-contribution-help"
                    }
                    onChange={(event) => {
                      const next = event.target.value;
                      if (
                        !next.includes("-") &&
                        next.replace(/\D/g, "").length <= 12
                      ) {
                        setAmount(formatAmountInput(next));
                        setError("");
                      }
                    }}
                    disabled={saving}
                  />
                  <p
                    className="text-xs text-muted-foreground"
                    id="monthly-contribution-help"
                  >
                    Salvar substitui o total anterior deste mês.
                  </p>
                  {error && (
                    <p
                      role="alert"
                      className="text-sm text-destructive"
                      id="monthly-contribution-error"
                    >
                      {error}
                    </p>
                  )}
                </div>
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={saving}
                    onClick={() => void save("0")}
                  >
                    Não aportei
                  </Button>
                  <Button type="submit" disabled={saving}>
                    {saving ? "Salvando…" : "Salvar aporte"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        )
      )}
    </div>
  );
}

export function MonthlyContributionTarget({
  month,
  owner,
}: {
  month: string;
  owner: string;
}) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const queryKey = [
    ...queryKeys.finances.all,
    "month-contribution-target",
    owner,
    month,
  ];
  const headers = { "x-finance-expected-owner": owner };
  const targetPath = path + "/target";
  type TargetResult = { target: { amountCents: string; month: string } | null };
  const query = useQuery({
    queryKey,
    queryFn: () =>
      apiRequest<TargetResult>(
        targetPath + "?month=" + encodeURIComponent(month),
        { headers },
        "Não foi possível consultar a meta.",
      ),
  });
  const target = query.data?.target;
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amountCents = amount.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
    if (!isContributionAmount(amountCents)) {
      setError("Informe o valor da meta em reais.");
      return;
    }
    setPending(true);
    setError("");
    try {
      const result = await apiRequest<TargetResult>(
        targetPath,
        {
          method: "PUT",
          headers,
          body: JSON.stringify({ month, amountCents }),
        },
        "Não foi possível salvar a meta.",
      );
      client.setQueryData(queryKey, result);
      setOpen(false);
    } catch {
      setError("Não foi possível salvar a meta. Tente novamente.");
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 border-b py-2">
      <div>
        <p className="text-sm font-medium">Meta de aporte</p>
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {query.isPending
            ? "Carregando…"
            : query.isError
              ? "Meta indisponível"
              : target
                ? formatCurrencyCents(target.amountCents)
                : "Não definida"}
        </p>
      </div>
      {query.isError ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="min-h-11"
          onClick={() => void query.refetch()}
        >
          Tentar consultar meta
        </Button>
      ) : (
        query.isSuccess &&
        isContributionMonthEditable(month) && (
          <Dialog
            open={open}
            onOpenChange={(next) => {
              if (pending) return;
              if (next) {
                setAmount(target ? formatAmountInput(target.amountCents) : "");
                setError("");
              }
              setOpen(next);
            }}
          >
            <DialogTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-11"
              >
                {target ? "Editar meta" : "Definir meta"}
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>
                  Meta de aporte · {contributionMonthLabel(month)}
                </DialogTitle>
                <DialogDescription>
                  Quanto você quer investir neste mês?
                </DialogDescription>
              </DialogHeader>
              <form
                onSubmit={(event) => void save(event)}
                className="space-y-4"
              >
                <div className="space-y-2">
                  <Label htmlFor="contribution-target-amount">
                    Meta em reais
                  </Label>
                  <Input
                    id="contribution-target-amount"
                    inputMode="numeric"
                    value={amount}
                    disabled={pending}
                    aria-invalid={Boolean(error)}
                    onChange={(event) => {
                      const value = event.target.value;
                      if (
                        !value.includes("-") &&
                        value.replace(/\D/g, "").length <= 12
                      ) {
                        setAmount(formatAmountInput(value));
                        setError("");
                      }
                    }}
                  />
                  {error && (
                    <p role="alert" className="text-sm text-destructive">
                      {error}
                    </p>
                  )}
                </div>
                <DialogFooter>
                  <Button type="submit" disabled={pending}>
                    {pending ? "Salvando…" : "Salvar meta"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        )
      )}
    </div>
  );
}

"use client";

import { notifyAchievementEvidenceUpdated } from "@/components/achievements/use-automatic-achievement-evaluation";
import { ChevronDown, CircleCheck, Info, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useShellAuthenticatedUserId } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api-client";
import type {
  EssentialExpenseChoice,
  PaidExpenseReview,
} from "@/lib/paid-essential-expense-review";
import { decimalToCents, formatCurrencyCents } from "@/lib/portfolio-money";

export type PaidExpenseContribution = {
  entryId: string;
  categoryId: string;
  description: string;
  date: string | null;
  originalAmount: string;
  amount: string;
};

type Classification = "essential" | "not-essential";

const reviewPath = "/api/finance-review/paid-essentials";
const reviewKey = (owner: string, month: string) =>
  ["finances", "paid-essentials", owner, month] as const;

function StoredClassification({
  owner,
  evidence,
  refreshing,
}: {
  owner: string;
  evidence: Extract<PaidExpenseReview, { status: "reviewable" }>;
  refreshing: boolean;
}) {
  const client = useQueryClient();
  const [choices, setChoices] = useState<
    Record<string, EssentialExpenseChoice>
  >(() =>
    Object.fromEntries(
      evidence.choices.map(({ entryId, classification }) => [
        entryId,
        classification,
      ]),
    ),
  );
  const persisting = useRef(false);
  const confirmation = useMutation({
    mutationFn: () =>
      apiRequest<PaidExpenseReview>(
        reviewPath,
        {
          method: "POST",
          headers: { "x-finance-expected-owner": owner },
          body: JSON.stringify({
            month: evidence.month,
            revision: evidence.revision,
            choices: evidence.rows.map(({ entryId }) => ({
              entryId,
              classification: choices[entryId],
            })),
          }),
        },
        "Não foi possível confirmar as despesas. Atualize a verificação e tente novamente.",
      ),
    onSuccess: (next) => {
      client.setQueryData(reviewKey(owner, evidence.month), next);
      notifyAchievementEvidenceUpdated();
    },
    onSettled: () => {
      persisting.current = false;
    },
  });
  const reviewed = evidence.rows.filter(
    ({ entryId }) => choices[entryId] !== undefined,
  ).length;
  const sameAsConfirmed =
    evidence.confirmed &&
    evidence.choices.every(
      ({ entryId, classification }) => choices[entryId] === classification,
    );
  return (
    <div
      className="space-y-3"
      aria-busy={confirmation.isPending}
      data-achievement-blocker={confirmation.isPending || undefined}
    >
      <p className="text-muted-foreground">
        Classifique só as despesas pagas no escopo conferido.
      </p>
      <ul className="space-y-3">
        {evidence.rows.map(({ entryId, description, netPaidCents }) => (
          <li key={entryId} className="border-t pt-2">
            <div className="grid min-w-0 items-center gap-1.5 sm:grid-cols-[minmax(0,1fr)_9.5rem] sm:gap-3">
              <div className="min-w-0 break-words">
                <p className="font-medium">{description}</p>
                <p className="text-muted-foreground tabular-nums">
                  {formatCurrencyCents(BigInt(netPaidCents))}
                </p>
              </div>
              <Select
                value={choices[entryId] ?? "unclassified"}
                disabled={confirmation.isPending}
                onValueChange={(value) => {
                  setChoices((previous) => {
                    const next = { ...previous };
                    if (value === "essential" || value === "not-essential")
                      next[entryId] = value;
                    else delete next[entryId];
                    return next;
                  });
                }}
              >
                <SelectTrigger
                  aria-label={`Classificar ${description}`}
                  className="min-h-11 w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unclassified">A classificar</SelectItem>
                  <SelectItem value="essential">Essencial</SelectItem>
                  <SelectItem value="not-essential">Não essencial</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </li>
        ))}
      </ul>
      <div aria-live="polite" className="flex flex-wrap items-center gap-2">
        <span>
          {reviewed} de {evidence.rows.length} revisadas
        </span>
        {sameAsConfirmed && (
          <Badge
            variant="outline"
            className="gap-1.5 border-emerald-600/30 text-emerald-800 dark:text-emerald-300"
          >
            <CircleCheck aria-hidden="true" className="size-3.5" />
            Classificação confirmada
          </Badge>
        )}
      </div>
      <Button
        type="button"
        variant="outline"
        className="min-h-11"
        disabled={
          refreshing ||
          confirmation.isPending ||
          sameAsConfirmed ||
          reviewed !== evidence.rows.length
        }
        onClick={() => {
          if (persisting.current) return;
          persisting.current = true;
          confirmation.mutate();
        }}
      >
        {confirmation.isPending
          ? "Confirmando…"
          : "Confirmar classificação das despesas"}
      </Button>
      {confirmation.error && (
        <p role="alert" className="text-destructive">
          {confirmation.error.message}
        </p>
      )}
    </div>
  );
}

// Use the existing realized expense detail (net of proven refunds and technical
// exclusions), not budgets, recurrence flags or the raw ledger total.
export function FinancialPaidEssentialReview({
  month,
  expenses,
  realizedEntries,
  pendingReconciliation,
}: {
  month: string;
  expenses: PaidExpenseContribution[];
  realizedEntries: Array<{
    id: string;
    kind: "INCOME" | "EXPENSE";
    actualDate: string | null;
    actualAmount: string | null;
    channel?: string | null;
    cardSettlementStatus?: "AGGREGATE" | "LINKED" | "NOT_RELATED" | null;
  }>;
  pendingReconciliation: boolean;
}) {
  const [choices, setChoices] = useState<Record<string, Classification>>({});
  const [expanded, setExpanded] = useState(false);
  const owner = useShellAuthenticatedUserId();
  const coverage = useQuery({
    queryKey: reviewKey(owner ?? "", month),
    queryFn: ({ signal }) =>
      apiRequest<PaidExpenseReview>(
        `${reviewPath}?month=${encodeURIComponent(month)}`,
        { signal, headers: { "x-finance-expected-owner": owner! } },
        "Não foi possível verificar as despesas.",
      ),
    enabled: expanded && Boolean(owner),
    retry: false,
  });
  const unique = new Set(expenses.map(({ entryId }) => entryId));
  const ambiguous = unique.size !== expenses.length;
  const byId = new Map(realizedEntries.map((entry) => [entry.id, entry]));
  const rows = ambiguous
    ? []
    : expenses.flatMap((entry) => {
        const cents = decimalToCents(entry.amount);
        const originalCents = decimalToCents(entry.originalAmount);
        const underlying = byId.get(entry.entryId);
        if (
          underlying?.kind !== "EXPENSE" ||
          underlying.actualDate !== entry.date ||
          decimalToCents(underlying.actualAmount) !== originalCents ||
          underlying.channel === "CARD" ||
          underlying.cardSettlementStatus === "AGGREGATE" ||
          underlying.cardSettlementStatus === "LINKED" ||
          entry.date?.slice(0, 7) !== month ||
          cents === null ||
          originalCents === null ||
          cents <= 0n ||
          cents > originalCents
        )
          return [];
        return [
          {
            entry,
            cents,
            key: JSON.stringify([
              entry.entryId,
              entry.date,
              entry.amount,
              entry.originalAmount,
              entry.categoryId,
              entry.description,
            ]),
          },
        ];
      });
  const total = rows.reduce(
    (sum, row) => (choices[row.key] === "essential" ? sum + row.cents : sum),
    0n,
  );
  const reviewed = rows.filter(({ key }) => choices[key] !== undefined).length;

  return (
    <section
      aria-label="Despesas essenciais pagas"
      className="space-y-2 rounded-md border p-3 text-sm"
    >
      <Button
        type="button"
        variant="ghost"
        className="min-h-11 w-full justify-between whitespace-normal px-1 text-left"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        Revisar despesas essenciais pagas
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "size-4 shrink-0 motion-safe:transition-transform",
            expanded && "rotate-180",
          )}
        />
      </Button>
      {expanded && owner && coverage.data?.status === "reviewable" && (
        <StoredClassification
          key={coverage.data.revision}
          owner={owner}
          evidence={coverage.data}
          refreshing={coverage.isFetching || coverage.isError}
        />
      )}
      {expanded && owner && (
        <>
          {coverage.isPending && (
            <p
              role="status"
              className="flex items-center gap-2 text-muted-foreground"
            >
              <LoaderCircle
                aria-hidden="true"
                className="size-4 motion-safe:animate-spin"
              />
              Verificando despesas e cobertura…
            </p>
          )}
          {coverage.isError && (
            <p role="alert" className="text-destructive">
              Não foi possível verificar as despesas agora.
            </p>
          )}
          {coverage.data?.status === "blocked" && (
            <p role="status">{coverage.data.reason}</p>
          )}
          <Button
            type="button"
            variant="ghost"
            className="min-h-11"
            disabled={coverage.isFetching}
            onClick={() => void coverage.refetch()}
          >
            Atualizar verificação
          </Button>
        </>
      )}
      {expanded && coverage.data?.status !== "reviewable" && (
        <>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
            <Badge variant="outline" className="gap-1.5 text-muted-foreground">
              <Info aria-hidden="true" className="size-3.5" />
              Cobertura não comprovada
            </Badge>
            <p>As marcações não são salvas.</p>
          </div>
          {pendingReconciliation && (
            <p>Resolva as pendências de conciliação antes de confirmar.</p>
          )}
          {ambiguous && (
            <p>
              Há lançamentos duplicados nesta leitura. A revisão não está
              disponível.
            </p>
          )}
          {!ambiguous && rows.length === 0 && (
            <p>Nenhuma despesa paga elegível para revisão nestes registros.</p>
          )}
          <ul className="space-y-3">
            {rows.map(({ entry, key, cents }) => (
              <li
                key={key}
                className="flex flex-wrap items-center justify-between gap-2 border-t pt-2"
              >
                <label className="flex w-full flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 break-words">
                    {entry.description} · {formatCurrencyCents(cents)}
                  </span>
                  <select
                    className="h-11 min-w-0 w-full rounded-md border border-input bg-background px-3 shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring sm:w-auto"
                    value={choices[key] ?? ""}
                    onChange={(event) => {
                      const value = event.currentTarget.value;
                      setChoices((current) => {
                        const next = { ...current };
                        if (value === "essential" || value === "not-essential")
                          next[key] = value;
                        else delete next[key];
                        return next;
                      });
                    }}
                  >
                    <option value="">A classificar</option>
                    <option value="essential">Essencial</option>
                    <option value="not-essential">Não essencial</option>
                  </select>
                </label>
              </li>
            ))}
          </ul>
          {rows.length > 0 && (
            <p aria-live="polite">
              {reviewed} de {rows.length} revisadas
              {reviewed > 0 && !pendingReconciliation
                ? ` · Subtotal de essenciais sinalizadas: ${formatCurrencyCents(total)}`
                : ""}
            </p>
          )}
        </>
      )}
    </section>
  );
}

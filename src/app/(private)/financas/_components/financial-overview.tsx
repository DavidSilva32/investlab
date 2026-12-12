"use client";

import {
  FinancialEntryDialog as EntryDialog,
  type SavedFinancialEntry,
  type FinancialEntryDraft,
} from "@/app/(private)/financas/_components/financial-entry-dialog";
import { FinancialEntriesTable } from "@/app/(private)/financas/_components/financial-entries-table";
import type { ImportedReviewStatement } from "./financial-review-reuse";
import { FinancialMonthlyUpdate } from "./financial-monthly-update";
import {
  MonthlyContributionRow,
  MonthlyContributionTarget,
} from "./monthly-contribution";
import { sourceScopeKey } from "@/lib/financial-source-scope";
import { FinancialSourceScopePanel } from "./financial-source-scope";
import { FinancialPaidEssentialReview } from "./financial-paid-essential-review";
import { FinancialAccountReconciliation } from "./financial-account-reconciliation";
import {
  notifyAchievementsUpdated,
  useAchievementExperience,
} from "@/components/achievements/achievement-host";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { DashboardBillsCard } from "@/app/(private)/_components/dashboard-bills-card";
import { FinancialHistory } from "@/app/(private)/financas/_components/financial-history";
import {
  FinancialCategoryChart,
  type FinancialCategorySelection,
} from "@/app/(private)/financas/_components/financial-category-chart";
import { FinancialCapacitySimulator } from "@/app/(private)/financas/_components/financial-capacity-simulator";
import { FinancialStatementImportDialog } from "@/app/(private)/financas/_components/financial-statement-import-dialog";
import { StatementImportMonthSummary } from "@/app/(private)/financas/_components/statement-import-month-summary";
import { FinancialEntryReviews } from "@/app/(private)/financas/_components/financial-entry-reviews";
import { FinancialCategoryBudgets } from "@/app/(private)/financas/_components/financial-category-budgets";
import { FinancialMonthlyPortfolioReview } from "@/app/(private)/financas/_components/financial-monthly-portfolio-review";
import { FinancialRecurrencesSheet as RecurrencesSheet } from "@/app/(private)/financas/_components/financial-recurrences-sheet";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FinancialEntrySearch } from "@/app/(private)/financas/_components/financial-entry-search";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Download,
  FileSpreadsheet,
  ListChecks,
  Plus,
  X,
} from "lucide-react";
import {
  newFinancialEntryParam,
  newFinancialEntryValue,
} from "@/lib/financial-entry-navigation";
import {
  financialEntryCsv,
  downloadFinancialEntryCsv,
} from "@/lib/financial-entry-csv";
import { ApiError, apiRequest } from "@/lib/api-client";
import type { StatementImportReview } from "@/lib/financial-statement-import-receipt";
import { queryKeys } from "@/lib/query-keys";
import { formatCurrency } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useAdminSupportView,
  useShellAuthenticatedUserId,
} from "@/components/app-shell";

type Kind = "INCOME" | "EXPENSE";
type Category = { id: string; kind: Kind; name: string; active: boolean };
type Entry = {
  id: string;
  kind: Kind;
  description: string;
  categoryId: string;
  categoryName: string;
  recurrenceId?: string | null;
  expectedAmount: string | null;
  expectedDate: string | null;
  actualAmount: string | null;
  actualDate: string | null;
  accountAlias?: string | null;
  channel?: string | null;
  cardSettlementStatus?: "AGGREGATE" | "LINKED" | "NOT_RELATED" | null;
  reviewStatus?: "NONE" | "REVERSAL_PENDING" | "REVERSAL_DISMISSED";
};
type Occurrence = {
  id: string;
  recurrenceId: string;
  kind: Kind;
  description: string;
  category: string | null;
  essential: boolean;
  dueDate: string;
  expectedAmount: string | null;
  actualAmount: string | null;
  actualDate: string | null;
  status: "planned" | "realized";
};
type Recurrence = {
  id: string;
  kind: Kind;
  description: string;
  categoryId: string | null;
  amount: string;
  frequency: string;
  firstDueDate: string;
  essential: boolean;
  active: boolean;
};
type HistoryMonth = {
  month: string;
  expectedIncome: string | null;
  realizedIncome: string | null;
  expectedExpenses: string | null;
  realizedExpenses: string | null;
  recordedBalance: string | null;
  completeness: "recorded_only";
};
type CategoryContribution = {
  categoryId: string;
  entryId: string;
  description: string;
  date: string | null;
  amount: string;
  originalAmount: string;
};
type Overview = {
  month: string;
  categoryContributions?: Record<
    FinancialCategorySelection["kind"],
    CategoryContribution[]
  >;
  summary: {
    expectedIncome: string | null;
    realizedIncome: string | null;
    expectedExpenses: string | null;
    realizedExpenses: string | null;
    expectedBalance: string | null;
    recordedBalance: string | null;
    undatedRecurringRealizations: number;
    completeness: "recorded_only" | "no_data";
  };
  categoryBreakdown: {
    income: Array<{
      categoryId: string;
      categoryName: string;
      amount: string;
    }>;
    expenses: Array<{
      categoryId: string;
      categoryName: string;
      amount: string;
    }>;
  };
  previousExpenseBreakdown?: {
    month: string;
    expenses: Overview["categoryBreakdown"]["expenses"];
  };
  entries: Entry[];
  declaredStatementPeriods?: Array<{ start: string; end: string }>;
  transferCandidates: Array<{
    entryId: string;
    relatedEntryId: string;
    entryDescription: string;
    relatedDescription: string;
    entryAccount: string;
    relatedAccount: string;
    actualAmount: string;
    entryDate: string;
    relatedDate: string;
  }>;
  reversalReviews: Array<{
    entryId: string;
    description: string;
    actualAmount: string | null;
    actualDate: string | null;
    candidates: Array<{
      entryId: string;
      description: string;
      actualDate: string;
      remainingAmount: string;
    }>;
    expenses: Array<{
      entryId: string;
      description: string;
      actualDate: string;
      remainingAmount: string;
    }>;
  }>;
  history: {
    months: HistoryMonth[];
    completeness: "recorded_only";
    explanation: string;
  };
  categories: Category[];
};
type RecurrenceOverview = {
  recurrences: Recurrence[];
  recurrenceOccurrences: Occurrence[];
};
const monthNow = () => {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  return `${parts.find((part) => part.type === "year")?.value}-${parts.find((part) => part.type === "month")?.value}`;
};
const money = (value: string | null) =>
  value === null ? "Sem registro" : formatCurrency(Number(value));
const financeMonth = (value: string | null) =>
  value && /^(19[0-9]{2}|20[0-9]{2})-(0[1-9]|1[0-2])$/.test(value)
    ? value
    : monthNow();

const monthLabel = (value: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}-01T00:00:00Z`));
const monthShift = (value: string, offset: number) => {
  const [year, month] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + offset, 1))
    .toISOString()
    .slice(0, 7);
};
const invalidateFinances = (client: ReturnType<typeof useQueryClient>) =>
  client.invalidateQueries({ queryKey: queryKeys.finances.all });

export function FinancialOverview() {
  const client = useQueryClient();
  const router = useRouter();
  const searchParams = useSearchParams();
  const supportView = useAdminSupportView();
  const achievements = useAchievementExperience();
  const canEdit = supportView === false;
  const authenticatedUserId = useShellAuthenticatedUserId();
  const ownScope = canEdit ? authenticatedUserId : undefined;
  const monthParam = searchParams.get("mes");
  const targetEntry = searchParams.get("lancamento");
  const recurrenceIntent = searchParams.get("gerenciar") === "recorrencias";
  const recurrenceParam = searchParams.get("recorrencia");
  const [month, setMonth] = useState(() => financeMonth(monthParam));
  const [importedStatement, setImportedStatement] = useState<
    (ImportedReviewStatement & { owner: string }) | null
  >(null);
  const [reviewOwner, setReviewOwner] = useState(ownScope);
  if (reviewOwner !== ownScope) {
    setReviewOwner(ownScope);
    setImportedStatement(null);
  }
  useEffect(() => {
    if (!importedStatement) return;
    const expiry = window.setTimeout(
      () => setImportedStatement(null),
      Math.max(0, importedStatement.expiresAt - Date.now()),
    );
    return () => window.clearTimeout(expiry);
  }, [importedStatement]);
  const [savedLocation, setSavedLocation] = useState<{
    id: string;
    month: string;
  } | null>(null);
  const [importReview, setImportReview] =
    useState<StatementImportReview | null>(null);
  const [focusedEntryId, setFocusedEntryId] = useState(targetEntry);
  const [selectionFromSearch, setSelectionFromSearch] = useState(false);
  const [categoryFocus, setCategoryFocus] =
    useState<FinancialCategorySelection | null>(null);
  const [targetRecurrence, setTargetRecurrence] = useState(
    searchParams.get("recorrencia"),
  );
  const entriesHeading = useRef<HTMLHeadingElement>(null);
  const [recurrencesOpen, setRecurrencesOpen] = useState(recurrenceIntent);
  const routeIntent =
    targetEntry || recurrenceIntent
      ? JSON.stringify([
          monthParam,
          targetEntry,
          recurrenceIntent,
          recurrenceParam,
        ])
      : null;
  const [handledRouteIntent, setHandledRouteIntent] = useState<string | null>(
    null,
  );
  if (handledRouteIntent !== routeIntent) {
    setHandledRouteIntent(routeIntent);
    if (routeIntent) {
      setCategoryFocus(null);
      setImportReview(null);
      setSelectionFromSearch(false);
      setImportedStatement(null);
      setFocusedEntryId(targetEntry);
      setMonth(financeMonth(monthParam));
      if (recurrenceIntent) {
        setTargetRecurrence(recurrenceParam);
        setRecurrencesOpen(true);
      }
    }
  }

  useEffect(() => {
    function restoreMonth() {
      const params = new URLSearchParams(window.location.search);
      setCategoryFocus(null);
      setImportReview(null);
      setSelectionFromSearch(false);
      setFocusedEntryId(params.get("lancamento"));
      setImportedStatement(null);
      setMonth(financeMonth(params.get("mes")));
    }

    window.addEventListener("popstate", restoreMonth);
    return () => window.removeEventListener("popstate", restoreMonth);
  }, []);

  function navigateToMonth(nextMonth: string, entryId?: string) {
    const url = new URL(window.location.href);
    url.searchParams.set("mes", nextMonth);
    if (entryId) url.searchParams.set("lancamento", entryId);
    else url.searchParams.delete("lancamento");
    if (url.href !== window.location.href) {
      window.history.pushState(null, "", url);
    }
    if (nextMonth !== month) setImportedStatement(null);
    setMonth(nextMonth);
  }

  function changeMonth(offset: number) {
    setCategoryFocus(null);
    setImportReview(null);
    setSelectionFromSearch(false);
    setFocusedEntryId(null);
    navigateToMonth(monthShift(month, offset));
  }
  const [entryOpen, setEntryOpen] = useState(false);
  const [entryIntentDismissed, setEntryIntentDismissed] = useState(false);
  const entryIntent =
    searchParams.get(newFinancialEntryParam) === newFinancialEntryValue;

  function handleEntryOpenChange(open: boolean) {
    setEntryOpen(open);
    if (!open) setEntryDraft(undefined);
    if (!open && entryIntent) {
      setEntryIntentDismissed(true);
      const remaining = new URLSearchParams(searchParams.toString());
      remaining.delete(newFinancialEntryParam);
      router.replace(remaining.size ? `/financas?${remaining}` : "/financas", {
        scroll: false,
      });
    }
  }

  const [statementImportOpen, setStatementImportOpen] = useState(false);
  const [statementReviewOpen, setStatementReviewOpen] = useState(false);
  const [reviewImportMonth, setReviewImportMonth] = useState<string | null>(
    null,
  );
  const [editingEntry, setEditingEntry] = useState<Entry | null>(null);
  const [entryDraft, setEntryDraft] = useState<FinancialEntryDraft>();
  const [editingRecurrenceId, setEditingRecurrenceId] = useState<string | null>(
    null,
  );
  const clearEditingRecurrenceRequest = useCallback(
    () => setEditingRecurrenceId(null),
    [],
  );
  const overviewKey = ownScope
    ? [...queryKeys.finances.overview(month), { owner: ownScope }]
    : queryKeys.finances.overview(month);
  const overview = useQuery({
    queryKey: overviewKey,
    queryFn: async () => {
      try {
        return await apiRequest<Overview>(
          `/api/finance-overview?month=${month}`,
          ownScope
            ? { headers: { "x-finance-expected-owner": ownScope } }
            : undefined,
          "Não foi possível carregar o fluxo financeiro.",
        );
      } catch (error) {
        if (ownScope && error instanceof ApiError && error.status === 403) {
          // Do not revive a rejected account's last data on a later network failure.
          client.setQueryData(overviewKey, null);
        }
        throw error;
      }
    },
  });
  const entryDialogOpen =
    canEdit &&
    (entryOpen || (entryIntent && !entryIntentDismissed && overview.isSuccess));
  const recurrences = useQuery({
    queryKey: queryKeys.finances.recurrences(month),
    enabled: recurrencesOpen || entryDialogOpen,
    queryFn: () =>
      apiRequest<RecurrenceOverview>(
        `/api/financial-recurrences?month=${month}`,
        undefined,
        "Não foi possível carregar as recorrências.",
      ),
  });
  const transientFailure =
    overview.error instanceof ApiError &&
    (overview.error.status === 0 || overview.error.status >= 500);
  const showingStaleOverview =
    overview.isError &&
    Boolean(ownScope) &&
    !overview.isPlaceholderData &&
    overview.data?.month === month &&
    transientFailure;
  const data =
    overview.isError && !showingStaleOverview ? undefined : overview.data;
  const monthLoading = overview.isPending;
  const allEntries = data?.entries ?? [];
  const categoryRows = categoryFocus
    ? (data?.categoryContributions?.[categoryFocus.kind].filter(
        (entry) => entry.categoryId === categoryFocus.categoryId,
      ) ?? [])
    : [];
  const categoryTotal = categoryFocus
    ? data?.categoryBreakdown[categoryFocus.kind].find(
        (category) => category.categoryId === categoryFocus.categoryId,
      )?.amount
    : undefined;
  const savedEntryInMonth = focusedEntryId
    ? data?.entries.find((entry) => entry.id === focusedEntryId)
    : undefined;
  const monthCsv = useMemo(
    () =>
      canEdit && data ? financialEntryCsv(month, data.entries ?? []) : null,
    [canEdit, data, month],
  );
  const importedIds = importReview?.entriesByMonth[month];
  const importedEntries = allEntries.filter((entry) =>
    importedIds?.includes(entry.id),
  );
  const overviewLoaded = overview.isSuccess;
  useEffect(() => {
    if ((focusedEntryId || importReview || categoryFocus) && overviewLoaded)
      entriesHeading.current?.focus();
  }, [focusedEntryId, importReview, categoryFocus, overviewLoaded, month]);

  function handleEntrySaved(saved: SavedFinancialEntry) {
    void invalidateFinances(client);
    setFocusedEntryId(null);
    setImportReview(null);
    setCategoryFocus(null);
    // Use a changed date when editing. Otherwise prefer the recorded date.
    const changedDate = editingEntry
      ? (saved?.actualDate !== editingEntry.actualDate && saved?.actualDate) ||
        (saved?.expectedDate !== editingEntry.expectedDate &&
          saved?.expectedDate)
      : null;
    const date = changedDate || saved?.actualDate || saved?.expectedDate;
    const savedMonth = date?.slice(0, 7);
    if (!saved?.id || !savedMonth || savedMonth === month) {
      setSavedLocation(null);
      return false;
    }
    setSavedLocation({ id: saved.id, month: savedMonth });
    return true;
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">
            Visão financeira
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight">
            Fluxo do mês
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border bg-card p-1">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Mês anterior"
              onClick={() => changeMonth(-1)}
            >
              <ArrowLeft className="size-4" />
            </Button>
            <span className="min-w-32 px-2 text-center text-sm font-medium capitalize">
              {monthLabel(month)}
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Próximo mês"
              onClick={() => changeMonth(1)}
            >
              <ArrowRight className="size-4" />
            </Button>
          </div>
          <Button
            disabled={!canEdit}
            onClick={() => {
              setReviewImportMonth(null);
              setStatementImportOpen(true);
            }}
          >
            <FileSpreadsheet className="mr-2 size-4" />
            Importar extrato
          </Button>
          <Button
            variant="outline"
            disabled={!canEdit}
            onClick={() => {
              setEditingRecurrenceId(null);
              setRecurrencesOpen(true);
            }}
          >
            <CalendarClock className="mr-2 size-4" />
            Recorrências
          </Button>
          <Button
            variant="outline"
            disabled={!canEdit}
            onClick={() => {
              setEditingEntry(null);
              setEntryDraft(undefined);
              setEntryOpen(true);
            }}
          >
            <Plus className="mr-2 size-4" />
            Novo lançamento
          </Button>
        </div>
      </header>
      {savedLocation && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 p-3">
          <p role="status" className="text-sm font-medium">
            Lançamento salvo em {monthLabel(savedLocation.month)}.
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() => {
                setCategoryFocus(null);
                navigateToMonth(savedLocation.month, savedLocation.id);
                setSelectionFromSearch(false);
                setFocusedEntryId(savedLocation.id);
                setSavedLocation(null);
              }}
            >
              Ver lançamento
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-11"
              aria-label="Dispensar confirmação"
              onClick={() => setSavedLocation(null)}
            >
              <X aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
      {!data && !monthLoading ? (
        <Card>
          <CardContent className="flex flex-col items-start gap-3 p-6">
            <p role="alert" className="text-sm text-destructive">
              {overview.error instanceof Error
                ? overview.error.message
                : "Não foi possível carregar o fluxo financeiro."}
            </p>
            <Button variant="outline" onClick={() => void overview.refetch()}>
              Tentar novamente
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          {showingStaleOverview && (
            <Card>
              <CardContent className="flex flex-col items-start gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <p role="status" className="text-sm">
                  Não foi possível atualizar este mês. Os dados exibidos podem
                  estar desatualizados.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  disabled={overview.isFetching}
                  onClick={() => void overview.refetch()}
                >
                  Tentar novamente
                </Button>
              </CardContent>
            </Card>
          )}
          <p role="status" className="sr-only">
            {monthLoading ? "Carregando os dados deste mês…" : ""}
          </p>
          <section
            aria-labelledby="finance-month-summary"
            className="space-y-3"
          >
            <h3 id="finance-month-summary" className="text-base font-semibold">
              Resumo do mês
            </h3>
            <p className="text-xs text-muted-foreground">
              Lançamentos registrados, não saldo bancário.
            </p>
            <div
              className="divide-y overflow-hidden rounded-xl border bg-card sm:grid sm:grid-cols-3 sm:divide-x sm:divide-y-0"
              aria-busy={monthLoading}
            >
              {[
                {
                  label: "Entradas realizadas",
                  value: data?.summary.realizedIncome,
                  tone: "text-status-success",
                },
                {
                  label: "Saídas realizadas",
                  value: data?.summary.realizedExpenses,
                  tone: "text-status-danger",
                },
                {
                  label: "Resultado registrado",
                  value: data?.summary.recordedBalance,
                  tone:
                    Number(data?.summary.recordedBalance) < 0
                      ? "text-status-danger"
                      : "text-foreground",
                },
              ].map(({ label, value, tone }) => (
                <div
                  key={label}
                  className={`min-w-0 ${value == null ? "text-muted-foreground" : tone}`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-4 py-3 sm:block sm:p-4">
                    <p className="text-sm opacity-85">{label}</p>
                    <div className="text-lg font-semibold tabular-nums sm:mt-2 sm:text-2xl">
                      {monthLoading ? (
                        <div
                          aria-hidden="true"
                          className="relative w-24 max-w-full"
                        >
                          <span className="invisible">—</span>
                          <Skeleton className="absolute inset-x-0 top-1/2 h-4 -translate-y-1/2" />
                        </div>
                      ) : (
                        money(value ?? null)
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
          {canEdit && month === monthNow() && (data || ownScope) && (
            <DashboardBillsCard />
          )}
          {data?.summary.completeness === "no_data" && (
            <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
              Ainda não há registros neste mês. Cadastre uma receita, despesa ou
              compromisso recorrente para acompanhar seu fluxo.
            </p>
          )}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3
                  ref={entriesHeading}
                  tabIndex={-1}
                  className="text-lg font-semibold"
                >
                  Lançamentos e vencimentos
                </h3>
                {canEdit &&
                  !importReview &&
                  !focusedEntryId &&
                  !categoryFocus && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-11 max-w-full whitespace-normal text-left"
                      disabled={monthCsv === null}
                      onClick={
                        monthCsv === null
                          ? undefined
                          : () => downloadFinancialEntryCsv(month, monthCsv)
                      }
                    >
                      <Download aria-hidden="true" />
                      Baixar CSV · {monthLabel(month)}
                    </Button>
                  )}
              </div>
              {canEdit && (
                <FinancialEntrySearch
                  categories={data?.categories ?? []}
                  onFocusResult={() => entriesHeading.current?.focus()}
                  onSelect={(entry) => {
                    setSavedLocation(null);
                    setImportReview(null);
                    setSelectionFromSearch(true);
                    setCategoryFocus(null);
                    navigateToMonth(entry.date.slice(0, 7), entry.id);
                    setFocusedEntryId(entry.id);
                  }}
                />
              )}
              {categoryFocus && (
                <div className="flex flex-wrap items-center gap-2">
                  <p role="status" className="text-sm text-muted-foreground">
                    {categoryFocus.kind === "income" ? "Entradas" : "Saídas"}{" "}
                    realizadas: {categoryFocus.categoryName} ·{" "}
                    {monthLabel(month)}
                    {categoryTotal !== undefined
                      ? ` · ${money(categoryTotal)}`
                      : ""}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11"
                    onClick={() => {
                      entriesHeading.current?.focus();
                      setCategoryFocus(null);
                    }}
                  >
                    Ver todos os lançamentos
                  </Button>
                </div>
              )}
              {importReview && (
                <div className="flex flex-wrap items-center gap-2">
                  <p role="status" className="text-sm text-muted-foreground">
                    Mostrando apenas o que entrou nesta importação.
                  </p>
                  <Select
                    value={month}
                    onValueChange={(period) => navigateToMonth(period)}
                  >
                    <SelectTrigger
                      aria-label="Mês da importação"
                      className="min-h-11 w-full sm:w-auto"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.keys(importReview.entriesByMonth)
                        .sort()
                        .reverse()
                        .map((period) => (
                          <SelectItem key={period} value={period}>
                            {monthLabel(period)}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11"
                    onClick={() => {
                      entriesHeading.current?.focus();
                      setImportReview(null);
                    }}
                  >
                    Ver todos os lançamentos
                  </Button>
                </div>
              )}
              {data && focusedEntryId && (
                <div className="flex flex-wrap items-center gap-2">
                  <p role="status" className="text-sm text-muted-foreground">
                    {savedEntryInMonth
                      ? focusedEntryId === targetEntry || selectionFromSearch
                        ? "Mostrando o lançamento selecionado."
                        : "Mostrando o lançamento salvo."
                      : "O lançamento não está mais disponível neste mês."}
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="min-h-11"
                    onClick={() => {
                      entriesHeading.current?.focus();
                      setFocusedEntryId(null);
                    }}
                  >
                    Ver todos os lançamentos
                  </Button>
                </div>
              )}
            </CardHeader>
            <CardContent
              className="min-w-0 overflow-x-auto pt-0"
              aria-busy={monthLoading}
            >
              {monthLoading ? (
                <div aria-hidden="true" className="divide-y rounded-md border">
                  <div className="grid grid-cols-[1fr_auto] gap-3 px-3 py-2 text-xs font-medium text-muted-foreground sm:grid-cols-[1fr_2fr_1fr_1fr]">
                    <span className="hidden sm:block">Data</span>
                    <span>Lançamento</span>
                    <span className="hidden sm:block">Categoria</span>
                    <span>Realizado</span>
                  </div>
                  {[1, 2, 3].map((row) => (
                    <div
                      key={row}
                      className="grid grid-cols-[1fr_auto] items-center gap-3 px-3 py-2.5 sm:grid-cols-[1fr_2fr_1fr_1fr]"
                    >
                      <Skeleton className="hidden h-4 w-16 max-w-full sm:block" />
                      <Skeleton className="h-4 w-32 max-w-full" />
                      <Skeleton className="hidden h-4 w-20 max-w-full sm:block" />
                      <Skeleton className="h-4 w-16 max-w-full" />
                    </div>
                  ))}
                </div>
              ) : categoryFocus ? (
                categoryRows.length ? (
                  <ul
                    aria-label="Lançamentos desta categoria"
                    className="divide-y"
                  >
                    {categoryRows.map((entry) => (
                      <li
                        key={entry.entryId}
                        className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="break-words font-medium">
                            {entry.description}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {entry.date?.split("-").reverse().join("/")}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold tabular-nums">
                            {money(entry.amount)}
                          </p>
                          {Number(entry.originalAmount) !==
                            Number(entry.amount) && (
                            <p className="text-xs text-muted-foreground">
                              Após estornos · original{" "}
                              {money(entry.originalAmount)}
                            </p>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="py-3 text-sm text-muted-foreground">
                    Nenhum lançamento realizado nesta categoria neste mês.
                  </p>
                )
              ) : importReview ? (
                importedEntries.length ? (
                  <ul
                    className="divide-y"
                    aria-label="Lançamentos desta importação"
                  >
                    {importedEntries.map((entry) => (
                      <li
                        key={entry.id}
                        className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 text-sm"
                      >
                        <div className="min-w-0 flex-1 break-words">
                          <p className="font-medium">{entry.description}</p>
                          <p className="text-xs text-muted-foreground">
                            {entry.categoryName}
                          </p>
                        </div>
                        <p className="font-semibold tabular-nums">
                          {money(entry.actualAmount)}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="py-3 text-sm text-muted-foreground">
                    Nenhum lançamento desta importação está disponível neste
                    mês.
                  </p>
                )
              ) : (
                <FinancialEntriesTable
                  key={focusedEntryId ? `${month}:${focusedEntryId}` : month}
                  entries={
                    focusedEntryId
                      ? savedEntryInMonth
                        ? [savedEntryInMonth]
                        : []
                      : allEntries
                  }
                  readOnly={!canEdit}
                  focusedEntryId={focusedEntryId}
                  onSaved={() => void invalidateFinances(client)}
                  onRealized={(entry) => {
                    const paidMonth = entry.actualDate?.slice(0, 7);
                    setSavedLocation(
                      paidMonth && paidMonth !== month
                        ? { id: entry.id, month: paidMonth }
                        : null,
                    );
                  }}
                  onEdit={(entry) => {
                    setEntryDraft(undefined);
                    setEditingEntry(entry);
                    setEntryOpen(true);
                  }}
                  onCopy={(entry) => {
                    setEditingEntry(null);
                    setEntryDraft({
                      kind: entry.kind,
                      description: entry.description,
                      categoryId: entry.categoryId,
                      ...(entry.actualAmount === null &&
                      entry.expectedAmount !== null
                        ? { mode: "planned", amount: entry.expectedAmount }
                        : { mode: "actual", amount: entry.actualAmount }),
                    });
                    setEntryOpen(true);
                  }}
                />
              )}
            </CardContent>
          </Card>
          <section
            aria-labelledby="finance-month-planning"
            className="space-y-3"
          >
            <h3 id="finance-month-planning" className="text-base font-semibold">
              Planejamento do mês
            </h3>
            {ownScope && (
              <>
                <MonthlyContributionRow
                  key={month + ":" + ownScope}
                  month={month}
                  owner={ownScope}
                />
                <MonthlyContributionTarget
                  key={"target:" + month + ":" + ownScope}
                  month={month}
                  owner={ownScope}
                />
              </>
            )}
            {canEdit && (
              <div className="flex flex-wrap items-center gap-2">
                <FinancialMonthlyUpdate
                  key={month + ":" + ownScope}
                  ownerScope={ownScope}
                  month={month}
                  onBankImport={() => {
                    setReviewImportMonth(month);
                    setStatementImportOpen(true);
                  }}
                />
                <Dialog
                  open={statementReviewOpen}
                  onOpenChange={setStatementReviewOpen}
                >
                  <DialogTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      disabled={monthLoading}
                    >
                      <ListChecks aria-hidden="true" />
                      Conferir extratos
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
                    <DialogHeader>
                      <DialogTitle>Conferir extratos</DialogTitle>
                      <DialogDescription>
                        {monthLabel(month)} · confira o que está registrado.
                      </DialogDescription>
                    </DialogHeader>
                    <FinancialAccountReconciliation
                      key={JSON.stringify([
                        "bank-reconciliation",
                        ownScope,
                        month,
                      ])}
                      month={month}
                      disabled={monthLoading}
                      entries={allEntries}
                      confirmation={
                        ownScope &&
                        achievements &&
                        overview.isSuccess &&
                        data?.month === month
                          ? {
                              ownerScope: ownScope,
                              importedStatement:
                                importedStatement?.owner === ownScope &&
                                importedStatement.month === month
                                  ? importedStatement
                                  : null,
                              onDiscardImportedStatement: () =>
                                setImportedStatement(null),
                              onFirstConfirmed: (account) => {
                                setImportedStatement((previous) =>
                                  previous?.owner === ownScope &&
                                  previous.month === month &&
                                  previous.account
                                    .trim()
                                    .toLocaleLowerCase("pt-BR") ===
                                    account.trim().toLocaleLowerCase("pt-BR")
                                    ? null
                                    : previous,
                                );
                                notifyAchievementsUpdated();
                                void client.invalidateQueries({
                                  queryKey: sourceScopeKey(ownScope, month),
                                });
                              },
                              monthInProgress: month >= monthNow(),
                              onBankImport: () => {
                                setStatementReviewOpen(false);
                                setReviewImportMonth(month);
                                setStatementImportOpen(true);
                              },
                            }
                          : undefined
                      }
                    />
                    {ownScope &&
                      achievements &&
                      overview.isSuccess &&
                      data?.month === month &&
                      month < monthNow() && (
                        <FinancialSourceScopePanel
                          key={JSON.stringify([
                            "financial-source-scope",
                            ownScope,
                            month,
                          ])}
                          month={month}
                          owner={ownScope}
                        />
                      )}
                    {ownScope &&
                      achievements &&
                      overview.isSuccess &&
                      data?.month === month &&
                      month < monthNow() &&
                      data.categoryContributions && (
                        <FinancialPaidEssentialReview
                          key={JSON.stringify([
                            "paid-essential-review",
                            ownScope,
                            month,
                          ])}
                          month={month}
                          expenses={data.categoryContributions.expenses}
                          realizedEntries={allEntries}
                          pendingReconciliation={Boolean(
                            data.transferCandidates?.length ||
                            data.reversalReviews?.length,
                          )}
                        />
                      )}
                  </DialogContent>
                </Dialog>
              </div>
            )}
          </section>
          <FinancialEntryReviews
            transfers={data?.transferCandidates ?? []}
            reversals={data?.reversalReviews ?? []}
            readOnly={!canEdit}
            onChanged={() => void invalidateFinances(client)}
          />
          <section
            aria-labelledby="finance-categories-title"
            className="space-y-3"
          >
            <h2
              id="finance-categories-title"
              className="text-base font-semibold"
            >
              Categorias e limites
            </h2>
            <FinancialCategoryChart
              loading={monthLoading}
              income={data?.categoryBreakdown?.income ?? []}
              expenses={data?.categoryBreakdown?.expenses ?? []}
              onSelect={
                data?.categoryContributions
                  ? (selection) => {
                      setImportReview(null);
                      setFocusedEntryId(null);
                      setCategoryFocus(selection);
                    }
                  : undefined
              }
            />
            {canEdit && (
              <FinancialCategoryBudgets
                key={month}
                month={month}
                monthLabel={monthLabel(month)}
                loadingOverview={monthLoading}
                categories={data?.categories ?? []}
                expenses={data?.categoryBreakdown?.expenses ?? []}
              />
            )}
          </section>
          <section aria-labelledby="finance-analysis" className="space-y-3">
            <h3 id="finance-analysis" className="text-base font-semibold">
              Análises e projeções
            </h3>
            <FinancialMonthlyPortfolioReview
              month={month}
              loadingOverview={monthLoading}
            />
            <FinancialHistory
              months={data?.history.months ?? []}
              loading={monthLoading}
            />
            <FinancialCapacitySimulator
              key={`simulator:${month}`}
              month={month}
              disabled={monthLoading}
            />
          </section>
        </>
      )}
      <EntryDialog
        key={editingEntry?.id ?? (entryDraft ? "copy-entry" : "new-entry")}
        open={entryDialogOpen}
        onOpenChange={handleEntryOpenChange}
        categories={data?.categories ?? []}
        categoryStatus={
          data
            ? undefined
            : overview.isError && !overview.isFetching
              ? { state: "error", retry: () => void overview.refetch() }
              : { state: "loading" }
        }
        entry={editingEntry}
        draft={entryDraft}
        recurrences={recurrences.data?.recurrences ?? []}
        recurrencesLoading={entryDialogOpen && recurrences.isPending}
        recurrencesError={entryDialogOpen && recurrences.isError}
        onSaved={handleEntrySaved}
      />
      <RecurrencesSheet
        open={recurrencesOpen}
        onOpenChange={(open) => {
          setRecurrencesOpen(open);
          if (!open) {
            setTargetRecurrence(null);
            if (recurrenceIntent) {
              const remaining = new URLSearchParams(searchParams.toString());
              remaining.delete("gerenciar");
              remaining.delete("recorrencia");
              const query = remaining.toString();
              router.replace(
                `/financas${query ? `?${query}` : ""}${window.location.hash}`,
                { scroll: false },
              );
            }
          }
        }}
        month={month}
        targetRecurrenceId={targetRecurrence}
        clearTargetRecurrence={() => setTargetRecurrence(null)}
        data={recurrences.data}
        loading={recurrences.isPending}
        error={
          recurrences.error instanceof Error ? recurrences.error.message : null
        }
        retry={() => void recurrences.refetch()}
        categories={data?.categories ?? []}
        onSaved={() => {
          void invalidateFinances(client);
        }}
        readOnly={!canEdit}
        editRecurrenceId={editingRecurrenceId}
        onEditRecurrenceHandled={clearEditingRecurrenceRequest}
      />
      <FinancialStatementImportDialog
        key={ownScope ?? "disabled"}
        open={statementImportOpen}
        onOpenChange={setStatementImportOpen}
        categories={data?.categories ?? []}
        retainReviewStatement={Boolean(ownScope && achievements)}
        onImported={(statement) => {
          if (ownScope)
            setImportedStatement(
              statement?.month === month
                ? { ...statement, owner: ownScope }
                : null,
            );
          void invalidateFinances(client);
        }}
        keepReviewMonth={reviewImportMonth}
        renderMonthSummary={(importedMonth) => (
          <StatementImportMonthSummary month={importedMonth} />
        )}
        onReview={(review, statement) => {
          setSavedLocation(null);
          setFocusedEntryId(null);
          setCategoryFocus(null);
          setImportReview(review);
          navigateToMonth(review.month);
          if (ownScope && statement)
            setImportedStatement({ ...statement, owner: ownScope });
        }}
      />
    </div>
  );
}

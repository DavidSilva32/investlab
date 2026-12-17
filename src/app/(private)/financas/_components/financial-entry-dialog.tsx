"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { CalendarClock, ChevronDown, CircleHelp } from "lucide-react";
import { toast } from "sonner";
import { apiRequest } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { NetworkConnectionNotice } from "@/components/network-connection-notice";
import {
  DatePickerField,
  getTodayDateIso,
} from "@/components/ui/date-picker-field";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { FinancialCategoryPicker } from "@/app/(private)/financas/_components/financial-category-picker";
import {
  formatAmountInput,
  formatBrazilianAmountValue,
  getCurrencyInputSelection,
  parseBrazilianAmount,
  resolveCurrencyInputSelection,
  type CurrencyInputSelection,
} from "@/lib/currency-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Kind = "INCOME" | "EXPENSE";
type EntryMode = "actual" | "planned" | "both";
type Category = { id: string; kind: Kind; name: string; active: boolean };
type Entry = {
  id: string;
  kind: Kind;
  description: string;
  categoryId: string;
  recurrenceId?: string | null;
  categoryName: string;
  expectedAmount: string | null;
  expectedDate: string | null;
  actualAmount: string | null;
  actualDate: string | null;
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
const frequencies = [
  ["WEEKLY", "Semanal"],
  ["BIWEEKLY", "Quinzenal"],
  ["MONTHLY", "Mensal"],
  ["BIMONTHLY", "A cada dois meses"],
  ["QUARTERLY", "Trimestral"],
  ["SEMIANNUALLY", "Semestral"],
  ["YEARLY", "Anual"],
] as const;
type Frequency = (typeof frequencies)[number][0];

function normalizeDescription(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim()
    .toLocaleLowerCase("pt-BR");
}

function nextDueDate(value: string, frequency: Frequency) {
  const intervals: Record<Frequency, number> = {
    WEEKLY: 7,
    BIWEEKLY: 14,
    MONTHLY: 1,
    BIMONTHLY: 2,
    QUARTERLY: 3,
    SEMIANNUALLY: 6,
    YEARLY: 12,
  };
  const [year, month, day] = value.split("-").map(Number);
  const interval = intervals[frequency];
  if (frequency === "WEEKLY" || frequency === "BIWEEKLY") {
    const date = new Date(Date.UTC(year, month - 1, day + interval));
    return date.toISOString().slice(0, 10);
  }
  const targetMonth = month - 1 + interval;
  const lastDay = new Date(Date.UTC(year, targetMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, targetMonth, Math.min(day, lastDay)))
    .toISOString()
    .slice(0, 10);
}

function getEntryMode(entry: Entry | null): EntryMode {
  if (entry?.expectedAmount && entry.actualAmount) return "both";
  if (entry?.expectedAmount) return "planned";
  return "actual";
}

export type FinancialEntryDraft = {
  kind: Kind;
  description: string;
  categoryId: string;
} & (
  | { mode: "actual"; amount: string | null }
  | { mode: "planned"; amount: string }
);

export type SavedFinancialEntry = Pick<
  Entry,
  "id" | "actualDate" | "expectedDate"
>;

export function FinancialEntryDialog({
  open,
  onOpenChange,
  categories,
  categoryStatus,
  calendarMonth,
  entry,
  draft,
  onSaved,
  recurrences = [],
  recurrencesLoading = false,
  recurrencesError = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: Category[];
  calendarMonth?: string;
  categoryStatus?: { state: "loading" } | { state: "error"; retry: () => void };
  entry: Entry | null;
  draft?: FinancialEntryDraft;
  onSaved: (entry: SavedFinancialEntry) => boolean | void;
  recurrences?: Recurrence[];
  recurrencesLoading?: boolean;
  recurrencesError?: boolean;
}) {
  const [kind, setKind] = useState<Kind>(
    entry?.kind ?? draft?.kind ?? "EXPENSE",
  );
  const [description, setDescription] = useState(
    entry?.description ?? draft?.description ?? "",
  );
  const [selectedCategoryId, setCategoryId] = useState(
    entry?.categoryId ?? draft?.categoryId ?? "",
  );
  const available = categories.filter(
    (category) => category.kind === kind && category.active,
  );
  const categoryId =
    !draft || available.some((category) => category.id === selectedCategoryId)
      ? selectedCategoryId
      : "";
  const [expectedAmount, setExpectedAmount] = useState(
    formatBrazilianAmountValue(
      entry?.expectedAmount ?? (draft?.mode === "planned" ? draft.amount : ""),
    ),
  );
  const [expectedDate, setExpectedDate] = useState(entry?.expectedDate ?? "");
  const [actualAmount, setActualAmount] = useState(
    formatBrazilianAmountValue(
      entry?.actualAmount ??
        (draft?.mode === "actual" ? (draft.amount ?? "") : ""),
    ),
  );
  const [actualDateOverride, setActualDate] = useState<string | null>(
    entry?.actualDate ?? null,
  );
  const [busy, setBusy] = useState(false);
  const [createRecurrence, setCreateRecurrence] = useState(false);
  const [planningOpen, setPlanningOpen] = useState(
    () => (draft?.mode ?? getEntryMode(entry)) !== "actual",
  );
  const [recurrenceOpen, setRecurrenceOpen] = useState(false);
  const [attemptedSave, setAttemptedSave] = useState(false);
  const [triedDate, setTriedDate] = useState<
    "actual-date" | "expected-date" | null
  >(null);
  const [entryMode, setEntryMode] = useState<EntryMode>(
    () => draft?.mode ?? getEntryMode(entry),
  );
  const [essential, setEssential] = useState(false);
  const [frequency, setFrequency] = useState<Frequency>("MONTHLY");
  const expectedAmountInputRef = useRef<HTMLInputElement>(null);
  const actualAmountInputRef = useRef<HTMLInputElement>(null);
  const expectedSelectionRef = useRef<CurrencyInputSelection | null>(null);
  const actualSelectionRef = useRef<CurrencyInputSelection | null>(null);
  const today = getTodayDateIso();
  const defaultActualDate =
    !entry &&
    !draft &&
    entryMode === "actual" &&
    !createRecurrence &&
    (calendarMonth === undefined || calendarMonth === today.slice(0, 7))
      ? today
      : "";
  const actualDate = actualDateOverride ?? defaultActualDate;
  const launchDate =
    [expectedDate, actualDate].filter(Boolean).sort().at(-1) ?? "";
  const nextOccurrence =
    createRecurrence && launchDate ? nextDueDate(launchDate, frequency) : "";
  const recurringEntry = Boolean(entry?.recurrenceId);
  const showExpectedFields =
    recurringEntry || createRecurrence || entryMode !== "actual";
  const showActualFields =
    recurringEntry || createRecurrence || entryMode !== "planned";
  const optionalPairs = recurringEntry || createRecurrence;
  const hasAnyPair = Boolean(
    expectedAmount || expectedDate || actualAmount || actualDate,
  );
  const selectInitialPair = optionalPairs && !hasAnyPair;
  const expectedRequired =
    showExpectedFields &&
    ((!optionalPairs && entryMode !== "actual") ||
      Boolean(expectedAmount || expectedDate) ||
      (selectInitialPair && entryMode === "planned"));
  const actualRequired =
    showActualFields &&
    ((!optionalPairs && entryMode !== "planned") ||
      Boolean(actualAmount || actualDate) ||
      (selectInitialPair && entryMode !== "planned"));
  const parsedExpectedAmount = parseBrazilianAmount(expectedAmount);
  const parsedActualAmount = parseBrazilianAmount(actualAmount);
  const descriptionError = description.trim() ? null : "Informe uma descrição.";
  const categoryError = categoryId ? null : "Escolha uma categoria.";
  const expectedAmountError =
    expectedRequired &&
    !(Number.isFinite(parsedExpectedAmount) && parsedExpectedAmount > 0)
      ? "Informe um valor previsto maior que R$ 0,00."
      : null;
  const actualAmountError =
    actualRequired &&
    !(Number.isFinite(parsedActualAmount) && parsedActualAmount > 0)
      ? "Informe um valor maior que R$ 0,00."
      : null;
  const expectedDateError =
    expectedRequired && !expectedDate ? "Informe a data prevista." : null;
  const actualDateError =
    actualRequired && !actualDate ? "Informe quando aconteceu." : null;
  const showAdvancedPairs = showActualFields && showExpectedFields;
  const noCategories = available.length === 0 && !categoryId;
  const categoryUnavailable = Boolean(categoryStatus) || noCategories;
  const duplicateRecurrence = recurrences.find(
    (recurrence) =>
      recurrence.active &&
      recurrence.kind === kind &&
      recurrence.categoryId === categoryId &&
      normalizeDescription(recurrence.description) ===
        normalizeDescription(description),
  );

  useLayoutEffect(() => {
    const fields = [
      [expectedAmountInputRef.current, expectedSelectionRef],
      [actualAmountInputRef.current, actualSelectionRef],
    ] as const;
    for (const [input, selectionRef] of fields) {
      const selection = selectionRef.current;
      if (!input || !selection) continue;
      const resolved = resolveCurrencyInputSelection(input.value, selection);
      input.setSelectionRange(resolved.start, resolved.end, resolved.direction);
      selectionRef.current = null;
    }
  }, [expectedAmount, actualAmount]);

  function handleAmountChange(
    value: string,
    selectionStart: number | null,
    selectionEnd: number | null,
    selectionDirection: "forward" | "backward" | "none" | null,
    setAmount: (value: string) => void,
    selectionRef: React.MutableRefObject<CurrencyInputSelection | null>,
  ) {
    const nextAmount = formatAmountInput(value);
    const start = selectionStart ?? value.length;
    const end = selectionEnd ?? start;
    selectionRef.current = getCurrencyInputSelection(
      value,
      nextAmount,
      start,
      end,
      selectionDirection,
    );
    setAmount(nextAmount);
  }

  function toggleRecurrence(checked: boolean) {
    setCreateRecurrence(checked);
    if (!checked) setEssential(false);
  }

  function changeEntryMode(nextMode: EntryMode) {
    setEntryMode(nextMode);
    if (nextMode === "actual") {
      setExpectedAmount("");
      setExpectedDate("");
    }
    if (nextMode === "planned") {
      setActualAmount("");
      setActualDate(null);
    }
  }

  function handleOpenChange(nextOpen: boolean) {
    setCreateRecurrence(false);
    setEssential(false);
    setFrequency("MONTHLY");
    setPlanningOpen(getEntryMode(entry) !== "actual");
    setRecurrenceOpen(false);
    setAttemptedSave(false);
    setTriedDate(null);
    if (!nextOpen && !entry) {
      setEntryMode("actual");
      setKind("EXPENSE");
      setDescription("");
      setCategoryId("");
      setExpectedAmount("");
      setExpectedDate("");
      setActualAmount("");
      setActualDate(null);
    }
    onOpenChange(nextOpen);
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || categoryUnavailable) return;

    const form = event.currentTarget;
    const inputHasInvalidDate = (fieldId: "actual-date" | "expected-date") =>
      form.querySelector<HTMLInputElement>(`#${fieldId}`)?.validity
        .customError === true;
    const invalidActualDate = inputHasInvalidDate("actual-date");
    const invalidExpectedDate = inputHasInvalidDate("expected-date");
    const firstError =
      (descriptionError && "entry-description") ||
      (actualAmountError && "actual-amount") ||
      ((actualDateError || invalidActualDate) && "actual-date") ||
      (expectedAmountError && "expected-amount") ||
      ((expectedDateError || invalidExpectedDate) && "expected-date") ||
      (categoryError && "entry-category");
    if (firstError) {
      setAttemptedSave(true);
      setTriedDate(
        invalidActualDate
          ? "actual-date"
          : invalidExpectedDate
            ? "expected-date"
            : null,
      );
      requestAnimationFrame(() =>
        form.querySelector<HTMLElement>(`#${firstError}`)?.focus(),
      );
      return;
    }
    setBusy(true);
    try {
      const payload = {
        ...(entry ? { id: entry.id } : {}),
        kind,
        description,
        categoryId,
        recurrenceId: entry?.recurrenceId ?? null,
        expectedAmount:
          showExpectedFields && expectedAmount ? parsedExpectedAmount : null,
        expectedDate: showExpectedFields ? expectedDate || null : null,
        actualAmount:
          showActualFields && actualAmount ? parsedActualAmount : null,
        actualDate: showActualFields ? actualDate || null : null,
        ...(createRecurrence
          ? {
              recurrence: {
                frequency,
                firstDueDate: nextOccurrence,
                essential: kind === "EXPENSE" && essential,
              },
            }
          : {}),
      };
      const saved = await apiRequest<SavedFinancialEntry>(
        "/api/financial-entries",
        { method: entry ? "PATCH" : "POST", body: JSON.stringify(payload) },
        "Não foi possível salvar o lançamento.",
      );
      if (!onSaved(saved)) {
        toast.success(
          createRecurrence
            ? entry
              ? "Lançamento atualizado e vinculado à recorrência."
              : "Lançamento cadastrado e vinculado à recorrência."
            : entry
              ? "Lançamento atualizado."
              : "Lançamento cadastrado.",
        );
      }
      handleOpenChange(false);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Não foi possível salvar o lançamento.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {entry
              ? "Editar lançamento"
              : draft
                ? "Copiar lançamento"
                : "Novo lançamento"}
          </DialogTitle>
          <DialogDescription>
            {draft
              ? "Informe uma nova data e revise os dados antes de salvar."
              : "Anote um gasto ou recebimento."}
          </DialogDescription>
        </DialogHeader>
        <NetworkConnectionNotice withinDialog />
        <form
          noValidate
          onSubmit={(event) => void save(event)}
          className="space-y-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <fieldset className="min-w-0 space-y-2">
              <legend className="text-sm font-medium">Movimento</legend>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ["EXPENSE", "Gastei"],
                    ["INCOME", "Recebi"],
                  ] as const
                ).map(([value, label]) => (
                  <Button
                    key={value}
                    type="button"
                    variant={kind === value ? "default" : "outline"}
                    aria-pressed={kind === value}
                    disabled={recurringEntry}
                    className="min-h-11"
                    onClick={() => {
                      if (value === kind) return;
                      setKind(value);
                      setCategoryId("");
                      if (value === "INCOME") setEssential(false);
                    }}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </fieldset>
            <div className="space-y-2">
              <Label htmlFor="entry-description">Descrição</Label>
              <Input
                id="entry-description"
                required
                maxLength={120}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder={
                  kind === "EXPENSE" ? "Ex.: Compra na Shopee" : "Ex.: Salário"
                }
                aria-invalid={attemptedSave && Boolean(descriptionError)}
                aria-describedby={
                  attemptedSave && descriptionError
                    ? "entry-description-error"
                    : undefined
                }
              />
              {attemptedSave && descriptionError && (
                <p
                  id="entry-description-error"
                  role="alert"
                  className="text-xs text-destructive"
                >
                  {descriptionError}
                </p>
              )}
            </div>
          </div>
          <div
            className={
              showAdvancedPairs ? "grid gap-4 sm:grid-cols-2" : undefined
            }
          >
            {showExpectedFields && (
              <div
                className={
                  showAdvancedPairs
                    ? "space-y-3 rounded-xl border p-4"
                    : "grid min-w-0 gap-3 sm:grid-cols-2"
                }
              >
                {showAdvancedPairs && (
                  <p className="text-sm font-medium">Planejado</p>
                )}
                <div className="space-y-2">
                  <Label htmlFor="expected-amount">Valor (R$)</Label>
                  <Input
                    id="expected-amount"
                    ref={expectedAmountInputRef}
                    aria-invalid={attemptedSave && Boolean(expectedAmountError)}
                    aria-describedby={
                      attemptedSave && expectedAmountError
                        ? "expected-amount-error"
                        : undefined
                    }
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={expectedAmount}
                    placeholder="R$ 0,00"
                    onChange={(event) =>
                      handleAmountChange(
                        event.target.value,
                        event.target.selectionStart,
                        event.target.selectionEnd,
                        event.target.selectionDirection,
                        setExpectedAmount,
                        expectedSelectionRef,
                      )
                    }
                  />
                  {attemptedSave && expectedAmountError && (
                    <p
                      id="expected-amount-error"
                      role="alert"
                      className="text-xs text-destructive"
                    >
                      {expectedAmountError}
                    </p>
                  )}
                </div>
                <DatePickerField
                  id="expected-date"
                  label="Data prevista"
                  value={expectedDate}
                  onChange={(date) => {
                    setExpectedDate(date);
                    setTriedDate(null);
                  }}
                  errorMessage={
                    triedDate === "expected-date"
                      ? "Digite uma data válida no formato dd/mm/aaaa."
                      : attemptedSave
                        ? expectedDateError
                        : null
                  }
                />
              </div>
            )}
            {showActualFields && (
              <div
                className={
                  showAdvancedPairs
                    ? "space-y-3 rounded-xl border p-4"
                    : "grid min-w-0 gap-3 sm:grid-cols-2"
                }
              >
                {showAdvancedPairs && (
                  <p className="text-sm font-medium">Já aconteceu</p>
                )}
                <div className="space-y-2">
                  <Label htmlFor="actual-amount">Valor (R$)</Label>
                  <Input
                    id="actual-amount"
                    ref={actualAmountInputRef}
                    aria-invalid={attemptedSave && Boolean(actualAmountError)}
                    aria-describedby={
                      attemptedSave && actualAmountError
                        ? "actual-amount-error"
                        : undefined
                    }
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={actualAmount}
                    placeholder="R$ 0,00"
                    onChange={(event) =>
                      handleAmountChange(
                        event.target.value,
                        event.target.selectionStart,
                        event.target.selectionEnd,
                        event.target.selectionDirection,
                        setActualAmount,
                        actualSelectionRef,
                      )
                    }
                  />
                  {attemptedSave && actualAmountError && (
                    <p
                      id="actual-amount-error"
                      role="alert"
                      className="text-xs text-destructive"
                    >
                      {actualAmountError}
                    </p>
                  )}
                </div>
                <DatePickerField
                  id="actual-date"
                  label="Quando?"
                  value={actualDate}
                  onChange={(date) => {
                    setActualDate(date);
                    setTriedDate(null);
                  }}
                  errorMessage={
                    triedDate === "actual-date"
                      ? "Digite uma data válida no formato dd/mm/aaaa."
                      : attemptedSave
                        ? actualDateError
                        : null
                  }
                />
              </div>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="entry-category">Categoria</Label>
            {categoryStatus?.state === "loading" ? (
              <p role="status" className="text-sm text-muted-foreground">
                Carregando categorias…
              </p>
            ) : categoryStatus?.state === "error" ? (
              <div className="space-y-2">
                <p role="alert" className="text-sm text-destructive">
                  Não foi possível carregar as categorias.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={categoryStatus.retry}
                >
                  Tentar novamente
                </Button>
              </div>
            ) : noCategories ? (
              <p role="status" className="text-sm text-muted-foreground">
                Não há categorias disponíveis para este tipo de lançamento.
              </p>
            ) : (
              <FinancialCategoryPicker
                id="entry-category"
                label="Categoria"
                groupForEntry
                errorMessage={attemptedSave ? categoryError : null}
                categories={available}
                value={categoryId}
                onValueChange={setCategoryId}
                disabled={Boolean(entry?.recurrenceId)}
                required
              />
            )}
          </div>
          {!recurringEntry && !createRecurrence && (
            <Collapsible open={planningOpen} onOpenChange={setPlanningOpen}>
              <CollapsibleTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  className="group min-h-11 w-full justify-between px-1 text-left font-medium"
                >
                  {entryMode === "actual"
                    ? "Planejar para depois"
                    : "Planejamento"}
                  <ChevronDown
                    aria-hidden="true"
                    className="size-4 group-data-[state=open]:rotate-180"
                  />
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent className="space-y-2 pb-2">
                <Label htmlFor="financial-entry-mode">Situação</Label>
                <Select
                  value={entryMode}
                  onValueChange={(value) => changeEntryMode(value as EntryMode)}
                >
                  <SelectTrigger
                    id="financial-entry-mode"
                    aria-label="Situação do lançamento"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="actual">Já aconteceu</SelectItem>
                    <SelectItem value="planned">
                      Só planejar para depois
                    </SelectItem>
                    <SelectItem value="both">
                      Comparar o que planejei com o que{" "}
                      {kind === "EXPENSE" ? "paguei" : "recebi"}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </CollapsibleContent>
            </Collapsible>
          )}
          {recurringEntry ? (
            <p className="text-sm text-muted-foreground">
              Este lançamento já está vinculado a uma recorrência.
            </p>
          ) : (
            <Collapsible open={recurrenceOpen} onOpenChange={setRecurrenceOpen}>
              <CollapsibleTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  className="group min-h-11 w-full justify-between px-1 text-left font-medium"
                >
                  <span>
                    {kind === "EXPENSE"
                      ? "Esta conta se repete?"
                      : "Este recebimento se repete?"}
                    {createRecurrence && (
                      <span className="text-xs text-muted-foreground">
                        {" "}
                        · Ativada
                      </span>
                    )}
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className="size-4 group-data-[state=open]:rotate-180"
                  />
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent className="space-y-3 rounded-xl border p-4">
                <label className="flex cursor-pointer items-start gap-3">
                  <Checkbox
                    checked={createRecurrence}
                    onCheckedChange={(checked) =>
                      toggleRecurrence(checked === true)
                    }
                    aria-label="Criar recorrência para este lançamento"
                  />
                  <span className="space-y-0.5">
                    <span className="flex items-center gap-2 text-sm font-medium">
                      <CalendarClock
                        aria-hidden="true"
                        className="size-4 text-muted-foreground"
                      />
                      Criar recorrência
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {entry
                        ? "O lançamento atual será preservado. A próxima ocorrência será calculada pela periodicidade."
                        : "Este lançamento será a primeira ocorrência. A próxima será calculada pela periodicidade."}
                    </span>
                  </span>
                </label>
                {createRecurrence && (
                  <div className="space-y-3 pl-7">
                    {kind === "EXPENSE" && (
                      <div className="flex items-center justify-between gap-2 rounded-lg border p-3">
                        <label className="flex cursor-pointer items-center gap-2 text-sm">
                          <Checkbox
                            checked={essential}
                            onCheckedChange={(checked) =>
                              setEssential(checked === true)
                            }
                            aria-label="Marcar recorrência como despesa essencial"
                          />
                          Despesa essencial
                        </label>
                        <Popover>
                          <PopoverTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-7 shrink-0"
                              aria-label="Ajuda sobre despesa essencial"
                            >
                              <CircleHelp
                                aria-hidden="true"
                                className="size-4 text-muted-foreground"
                              />
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent
                            align="end"
                            className="max-w-64 text-sm"
                          >
                            Marque gastos necessários para manter suas
                            necessidades básicas. Eles compõem a base mensal da
                            sua reserva de emergência.
                          </PopoverContent>
                        </Popover>
                      </div>
                    )}
                    <div className="space-y-2">
                      <Label>Periodicidade</Label>
                      <Select
                        value={frequency}
                        onValueChange={(value) =>
                          setFrequency(value as Frequency)
                        }
                      >
                        <SelectTrigger aria-label="Periodicidade da recorrência">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {frequencies.map(([value, label]) => (
                            <SelectItem key={value} value={value}>
                              {label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {nextOccurrence && (
                      <p className="text-xs text-muted-foreground">
                        Próximo vencimento:{" "}
                        {new Intl.DateTimeFormat("pt-BR", {
                          timeZone: "UTC",
                        }).format(new Date(`${nextOccurrence}T00:00:00Z`))}
                      </p>
                    )}
                    {recurrencesLoading && (
                      <p
                        role="status"
                        className="text-xs text-muted-foreground"
                      >
                        Verificando recorrências existentes…
                      </p>
                    )}
                    {recurrencesError && !recurrencesLoading && (
                      <p
                        role="status"
                        className="text-xs text-amber-700 dark:text-amber-300"
                      >
                        Não foi possível verificar possíveis duplicidades.
                      </p>
                    )}
                    {duplicateRecurrence && !recurrencesLoading && (
                      <p
                        role="status"
                        className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm"
                      >
                        Já existe uma recorrência ativa parecida:{" "}
                        {duplicateRecurrence.description}. Confira antes de
                        continuar.
                      </p>
                    )}
                  </div>
                )}
              </CollapsibleContent>
            </Collapsible>
          )}
          <DialogFooter className="flex-col-reverse sm:flex-row sm:justify-end">
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenChange(false)}
              >
                Cancelar
              </Button>
              <Button
                disabled={
                  busy ||
                  categoryUnavailable ||
                  (createRecurrence && recurrencesLoading)
                }
              >
                {busy ? "Salvando…" : "Salvar lançamento"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

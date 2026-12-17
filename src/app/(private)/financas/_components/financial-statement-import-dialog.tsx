"use client";

import Image from "next/image";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CheckCircle2, ChevronDown, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getApiMessage } from "@/lib/api-message";
import {
  IMPORT_UPLOAD_LIMIT_LABEL,
  IMPORT_UPLOAD_MAX_BYTES,
  IMPORT_UPLOAD_TOO_LARGE,
} from "@/lib/import-upload";
import { apiRequest } from "@/lib/api-client";
import type {
  StatementImportReceipt,
  StatementImportReview,
} from "@/lib/financial-statement-import-receipt";
import { toast } from "sonner";
import { FinancialCategoryPicker } from "@/app/(private)/financas/_components/financial-category-picker";
import type {
  DeclaredStatementPeriod,
  ParsedStatementRow,
} from "@/backend/services/financial-statement-import-parser";

import {
  getImportedReviewStatement,
  type ImportedReviewStatement,
} from "./financial-review-reuse";

type Kind = "INCOME" | "EXPENSE";
type Category = {
  id: string;
  kind: Kind;
  name: string;
  active: boolean;
};
type PreviewResponse = {
  hash: string;
  coverageStart?: string | null;
  coverageEnd?: string | null;
  declaredPeriod?: DeclaredStatementPeriod | null;
  accountAliases?: string[];
  detectedAccountLabel?: string | null;
  detectedBank?: "INTER" | null;
  rows: Array<
    ParsedStatementRow & {
      alreadyImported?: boolean;
      categoryId?: string | null;
      categorySource?: "saved" | "suggested" | null;
      possibleDuplicate: boolean;
      possibleDuplicateAccountAliases?: string[];
      otherPossibleDuplicateAccountAliases?: string[];
      accountDuplicateCandidates?: Array<{
        entryId: string;
        accountAlias: string;
      }>;
      manualDuplicateCandidates?: Array<{ id: string; description: string }>;
      reversalReview?: boolean;
    }
  >;
};
type ReviewRow = ParsedStatementRow & {
  alreadyImported?: boolean;
  possibleDuplicate: boolean;
  possibleDuplicateAccountAliases: string[];
  otherPossibleDuplicateAccountAliases: string[];
  accountDuplicateCandidates: Array<{ entryId: string; accountAlias: string }>;
  accountDuplicateEntryId: string;
  manualDuplicateCandidates: Array<{ id: string; description: string }>;
  manualDuplicateEntryId: string;
  confirmedDistinct: boolean;
  reversalReview: boolean;
  categoryId: string;
  categorySource?: "saved" | "suggested";
  included: boolean;
};

function normalizeAccountLabel(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLocaleLowerCase("pt-BR");
}

function possibleInternalTransfer(description: string) {
  return /\b(?:transferencia|pix|ted)\b.*\b(?:entre (?:as )?(?:minhas )?contas|mesma titularidade|contas? proprias?)\b/.test(
    normalizeAccountLabel(description),
  );
}

function needsPreviewReview(row: PreviewResponse["rows"][number]) {
  return (
    row.errors.length > 0 ||
    !row.categoryId ||
    row.categorySource === "suggested" ||
    row.possibleDuplicate ||
    Boolean(row.manualDuplicateCandidates?.length) ||
    Boolean(row.reversalReview) ||
    possibleInternalTransfer(row.description)
  );
}

function PreviewReviewHints({ row }: { row: ReviewRow }) {
  return (
    <>
      {row.categorySource && (
        <p className="mt-1 text-xs text-muted-foreground">
          {row.categorySource === "saved"
            ? "Categoria lembrada"
            : "Categoria sugerida"}
        </p>
      )}
      {possibleInternalTransfer(row.description) && (
        <p className="mt-1 text-xs font-medium text-status-warning">
          Possível transferência entre contas. Confira antes de importar.
        </p>
      )}
    </>
  );
}

export function isStatementImportRowIgnored(input: {
  alreadyImported?: boolean;
  hasUnresolvedManualDuplicate: boolean;
  manualDuplicateEntryId: string;
  accountDuplicateEntryId: string;
  matchesSelectedAccount: boolean;
}) {
  if (input.alreadyImported) return true;
  return (
    !input.hasUnresolvedManualDuplicate &&
    Boolean(
      input.manualDuplicateEntryId ||
      input.accountDuplicateEntryId ||
      input.matchesSelectedAccount,
    )
  );
}

function toIsoDate(value: string | null) {
  if (!value) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (iso) {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
      ? value
      : null;
  }
  const parts = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!parts) return null;
  const day = Number(parts[1]);
  const month = Number(parts[2]);
  const year = Number(parts[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
    ? `${parts[3]}-${parts[2]}-${parts[1]}`
    : null;
}

function formatDateForDisplay(value: string | null) {
  if (!value) return "";
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return iso ? `${iso[3]}/${iso[2]}/${iso[1]}` : value;
}

function applyDateMask(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

async function postPreview(file: File) {
  const form = new FormData();
  form.set("file", file);
  const response = await fetch("/api/financial-statement-import/preview", {
    method: "POST",
    body: form,
  });
  if (response.status === 413) throw new Error(IMPORT_UPLOAD_TOO_LARGE);
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (!response.ok)
    throw new Error(getApiMessage(body, "Não foi possível ler o extrato."));
  return body as PreviewResponse;
}

export function FinancialStatementImportDialog({
  open,
  onOpenChange,
  categories,
  onImported,
  onReview,
  onOpenReconciliation,
  renderMonthSummary,
  keepReviewMonth,
  retainReviewStatement = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: Category[];
  onImported: (statement?: ImportedReviewStatement) => void;
  onReview: (
    review: StatementImportReview,
    statement?: ImportedReviewStatement,
  ) => void;
  onOpenReconciliation?: () => void;
  renderMonthSummary?: (month: string) => ReactNode;
  keepReviewMonth?: string | null;
  retainReviewStatement?: boolean;
}) {
  const requestGeneration = useRef(0);
  const confirmingRequest = useRef(false);
  const receiptStatement = useRef<ImportedReviewStatement | undefined>(
    undefined,
  );
  const receiptExpiry = useRef<number | undefined>(undefined);
  const receiptHeading = useRef<HTMLHeadingElement>(null);
  const [receipt, setReceipt] = useState<StatementImportReceipt | null>(null);
  const [deferredCount, setDeferredCount] = useState(0);
  const [selectedReviewMonth, setSelectedReviewMonth] = useState<string>();
  const importedMonths = Object.keys(receipt?.entriesByMonth ?? {}).sort();
  const reviewMonth = selectedReviewMonth ?? importedMonths.at(-1);

  useEffect(() => {
    if (receipt) receiptHeading.current?.focus();
  }, [receipt]);
  const [file, setFile] = useState<File | null>(null);
  const [sizeError, setSizeError] = useState(false);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [reviewRows, setReviewRows] = useState<ReviewRow[]>([]);
  const [rememberCategories, setRememberCategories] = useState(true);
  const [statementSource, setStatementSource] = useState<"GENERAL" | "INTER">(
    "GENERAL",
  );
  const [accountAlias, setAccountAlias] = useState("");
  const [accountChoice, setAccountChoice] = useState("unknown");
  const [accountOptionsOpen, setAccountOptionsOpen] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [confirmationError, setConfirmationError] = useState<string | null>(
    null,
  );
  const [showAllRows, setShowAllRows] = useState(false);
  const [rowLimit, setRowLimit] = useState(8);

  const includedRows = useMemo(
    () => reviewRows.filter((row) => row.included),
    [reviewRows],
  );
  const detectedAccountLabel = preview?.detectedAccountLabel;
  const suggestedSavedAliases = detectedAccountLabel
    ? (preview?.accountAliases ?? []).filter(
        (alias) =>
          normalizeAccountLabel(alias) ===
          normalizeAccountLabel(detectedAccountLabel),
      )
    : [];
  const suggestedAlias =
    suggestedSavedAliases.length === 1
      ? suggestedSavedAliases[0]
      : (preview?.detectedAccountLabel?.trim() ?? "");
  const missingNewAccountLabel =
    accountChoice === "new" && !accountAlias.trim();
  const matchesSelectedAccount = (row: ReviewRow) =>
    Boolean(
      accountAlias.trim() &&
      [
        ...row.possibleDuplicateAccountAliases,
        ...row.otherPossibleDuplicateAccountAliases,
      ].some(
        (alias) =>
          normalizeAccountLabel(alias) === normalizeAccountLabel(accountAlias),
      ),
    );
  const requiresDuplicateReview = (row: ReviewRow) =>
    row.possibleDuplicate &&
    !row.accountDuplicateEntryId &&
    (!accountAlias.trim() ||
      row.possibleDuplicateAccountAliases.some((alias) => !alias.trim()) ||
      row.otherPossibleDuplicateAccountAliases.some((alias) => !alias.trim()));
  const hasUnresolvedManualDuplicate = (row: ReviewRow) =>
    row.manualDuplicateCandidates.length > 0 &&
    !row.manualDuplicateEntryId &&
    !row.confirmedDistinct;
  const needsResolution = (row: ReviewRow) =>
    row.errors.length > 0 ||
    !row.kind ||
    !row.actualDate ||
    !row.amount ||
    (!row.categoryId &&
      !row.alreadyImported &&
      !row.manualDuplicateEntryId &&
      !row.accountDuplicateEntryId &&
      !matchesSelectedAccount(row)) ||
    (requiresDuplicateReview(row) && !row.confirmedDistinct) ||
    (Boolean(row.accountDuplicateEntryId) && !accountAlias.trim()) ||
    hasUnresolvedManualDuplicate(row);
  const confirmableRows = includedRows.filter((row) => !needsResolution(row));
  const ignoredRows = includedRows.filter((row) =>
    isStatementImportRowIgnored({
      alreadyImported: row.alreadyImported,
      hasUnresolvedManualDuplicate: hasUnresolvedManualDuplicate(row),
      manualDuplicateEntryId: row.manualDuplicateEntryId,
      accountDuplicateEntryId: row.accountDuplicateEntryId,
      matchesSelectedAccount: matchesSelectedAccount(row),
    }),
  );
  const pendingReviewRows = reviewRows.filter(
    (row) =>
      !row.alreadyImported &&
      (row.included || row.errors.length > 0) &&
      needsResolution(row),
  );
  const importableCount = confirmableRows.filter(
    (row) => !ignoredRows.includes(row),
  ).length;
  const hasExplicitAssociation = confirmableRows.some(
    (row) =>
      row.accountDuplicateEntryId ||
      row.manualDuplicateEntryId ||
      matchesSelectedAccount(row),
  );
  const zeroReadyMessage = pendingReviewRows.length
    ? "Nenhum pronto. Confira os lançamentos sinalizados."
    : reviewRows.every((row) => row.alreadyImported)
      ? "Este extrato já foi importado."
      : "Nenhum lançamento novo selecionado.";
  const editableRows = reviewRows.filter((row) => !row.alreadyImported);
  const alreadyImportedRows = reviewRows.filter((row) => row.alreadyImported);
  // Capture the initial review scope so a field doesn't disappear while editing.
  const initialReviewIds = new Set(
    preview?.rows.filter(needsPreviewReview).map((row) => row.sourceRow),
  );
  for (const row of pendingReviewRows) initialReviewIds.add(row.sourceRow);
  const exceptionRows = editableRows.filter((row) =>
    initialReviewIds.has(row.sourceRow),
  );
  const canFocusReview =
    exceptionRows.length > 0 && exceptionRows.length < reviewRows.length;
  const showingAllRows = !canFocusReview || showAllRows;
  const rowsForReview = showingAllRows ? editableRows : exceptionRows;
  // Keep unresolved rows first, even if they were initially ready.
  const actionableIds = new Set(pendingReviewRows.map((row) => row.sourceRow));
  const orderedRows = showingAllRows
    ? rowsForReview
    : [
        ...rowsForReview.filter((row) => actionableIds.has(row.sourceRow)),
        ...rowsForReview.filter((row) => !actionableIds.has(row.sourceRow)),
      ];
  const visibleRows = orderedRows.slice(0, rowLimit);
  const duplicateWillBeIgnored = (row: ReviewRow) =>
    isStatementImportRowIgnored({
      alreadyImported: row.alreadyImported,
      hasUnresolvedManualDuplicate: hasUnresolvedManualDuplicate(row),
      manualDuplicateEntryId: row.manualDuplicateEntryId,
      accountDuplicateEntryId: row.accountDuplicateEntryId,
      matchesSelectedAccount: matchesSelectedAccount(row),
    });
  const activeCategories = categories.filter((category) => category.active);
  const reset = () => {
    requestGeneration.current += 1;
    receiptStatement.current = undefined;
    window.clearTimeout(receiptExpiry.current);
    setReceipt(null);
    setDeferredCount(0);
    setFile(null);
    setSizeError(false);
    setPreviewError(null);
    setAccountOptionsOpen(false);
    setPreview(null);
    setReviewRows([]);
    setRememberCategories(true);
    setAccountAlias("");
    setAccountChoice("unknown");

    setLoading(false);
    setConfirmationError(null);
    setReviewOpen(false);
    setShowAllRows(false);
    setRowLimit(8);
  };

  useEffect(() => {
    if (open) return;
    requestGeneration.current += 1;
    receiptStatement.current = undefined;
    window.clearTimeout(receiptExpiry.current);
  }, [open]);
  useEffect(
    () => () => {
      requestGeneration.current += 1;
      window.clearTimeout(receiptExpiry.current);
    },
    [],
  );

  const chooseFile = async (selected: File | null) => {
    reset();
    if (!selected) return;
    const generation = ++requestGeneration.current;
    setFile(selected);
    if (selected.size > IMPORT_UPLOAD_MAX_BYTES) {
      setSizeError(true);
      return;
    }
    setLoading(true);
    try {
      const result = await postPreview(selected);
      if (generation !== requestGeneration.current) return;
      setPreview(result);
      setAccountAlias("");
      setAccountChoice("unknown");
      setReviewRows(
        result.rows.map((row) => ({
          ...row,
          categoryId: row.categoryId ?? "",
          categorySource: row.categorySource ?? undefined,
          possibleDuplicateAccountAliases:
            row.possibleDuplicateAccountAliases ?? [],
          otherPossibleDuplicateAccountAliases:
            row.otherPossibleDuplicateAccountAliases ?? [],
          accountDuplicateCandidates: row.accountDuplicateCandidates ?? [],
          accountDuplicateEntryId: "",
          manualDuplicateCandidates: row.manualDuplicateCandidates ?? [],
          manualDuplicateEntryId: "",
          confirmedDistinct: false,
          reversalReview: row.reversalReview ?? false,
          included: row.errors.length === 0,
        })),
      );
    } catch (caught) {
      if (generation !== requestGeneration.current) return;
      if (
        caught instanceof Error &&
        caught.message === IMPORT_UPLOAD_TOO_LARGE
      ) {
        setSizeError(true);
        return;
      }
      const message =
        caught instanceof Error
          ? caught.message
          : "Não foi possível ler o extrato.";
      setPreviewError(message);
      toast.error(message);
    } finally {
      if (generation === requestGeneration.current) setLoading(false);
    }
  };

  const confirm = async (selectedPreview: PreviewResponse) => {
    if (
      confirmingRequest.current ||
      loading ||
      missingNewAccountLabel ||
      (!importableCount && !hasExplicitAssociation)
    )
      return;
    confirmingRequest.current = true;
    const generation = requestGeneration.current;
    setConfirming(true);
    setConfirmationError(null);
    try {
      const result = await apiRequest<StatementImportReceipt>(
        "/api/financial-statement-import/confirm",
        {
          method: "POST",
          body: JSON.stringify({
            fileHash: selectedPreview.hash,
            coverageStart: selectedPreview.coverageStart ?? null,
            coverageEnd: selectedPreview.coverageEnd ?? null,
            declaredPeriod: selectedPreview.declaredPeriod ?? null,
            accountAlias: accountAlias.trim() || null,
            rememberCategories,
            rows: confirmableRows.map((row) => ({
              sourceRow: row.sourceRow,
              kind: row.kind,
              description: row.description.trim(),
              categoryId: row.categoryId || null,
              manualDuplicateEntryId: row.manualDuplicateEntryId || null,
              accountDuplicateEntryId: row.accountDuplicateEntryId || null,
              confirmedDistinct: row.confirmedDistinct,
              actualDate: toIsoDate(row.actualDate),
              actualAmount: Number(String(row.amount).replace(",", ".")),
            })),
          }),
        },
        "Não foi possível confirmar o resultado da importação.",
      );
      const statement =
        retainReviewStatement && generation === requestGeneration.current
          ? getImportedReviewStatement({
              account: accountAlias,
              file,
              period: selectedPreview.declaredPeriod,
              receipt: result,
            })
          : undefined;
      reset();
      receiptStatement.current = statement;
      if (statement) {
        receiptExpiry.current = window.setTimeout(
          () => {
            receiptStatement.current = undefined;
          },
          Math.max(0, statement.expiresAt - Date.now()),
        );
        onImported(statement);
      } else onImported();
      setSelectedReviewMonth(undefined);
      setDeferredCount(pendingReviewRows.length);
      setReceipt(result);
    } catch (caught) {
      setConfirmationError(
        caught instanceof Error
          ? caught.message
          : "Não foi possível confirmar o resultado da importação.",
      );
    } finally {
      confirmingRequest.current = false;
      setConfirming(false);
    }
  };

  const normalizeDescription = (description: string) =>
    description.trim().toLocaleLowerCase("pt-BR").replace(/\s+/g, " ");
  const updateRow = (current: ReviewRow, patch: Partial<ReviewRow>) =>
    setReviewRows((rows) => {
      if (patch.categoryId !== undefined && current.kind) {
        const descriptionKey = normalizeDescription(current.description);
        return rows.map((row) =>
          row.kind === current.kind &&
          normalizeDescription(row.description) === descriptionKey
            ? {
                ...row,
                categoryId: patch.categoryId!,
                categorySource: undefined,
              }
            : row,
        );
      }
      const fingerprintChanged =
        patch.kind !== undefined ||
        patch.description !== undefined ||
        patch.actualDate !== undefined ||
        patch.amount !== undefined;
      return rows.map((row) =>
        row.sourceRow === current.sourceRow
          ? {
              ...row,
              ...patch,
              ...(fingerprintChanged
                ? {
                    possibleDuplicate: false,
                    possibleDuplicateAccountAliases: [],
                    otherPossibleDuplicateAccountAliases: [],
                    accountDuplicateCandidates: [],
                    accountDuplicateEntryId: "",
                    manualDuplicateCandidates: [],
                    manualDuplicateEntryId: "",
                    confirmedDistinct: false,
                    ...(patch.description !== undefined ||
                    patch.kind !== undefined
                      ? { reversalReview: false }
                      : {}),
                  }
                : {}),
              ...(patch.description !== undefined || patch.kind !== undefined
                ? { categoryId: "", categorySource: undefined }
                : {}),
            }
          : row,
      );
    });
  const updateDate = (current: ReviewRow, value: string) => {
    const actualDate = applyDateMask(value);
    const dateError = "Confira a data informada.";
    updateRow(current, {
      actualDate,
      errors: [
        ...current.errors.filter(
          (message) => !message.startsWith("Confira a data"),
        ),
        ...(toIsoDate(actualDate) ? [] : [dateError]),
      ],
    });
  };
  function handleOpenChange(next: boolean) {
    if (confirmingRequest.current) return;
    onOpenChange(next);
    setStatementSource("GENERAL");
    reset();
  }
  if (receipt)
    return (
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <CheckCircle2 aria-hidden="true" className="size-6 text-primary" />
            <DialogTitle ref={receiptHeading} tabIndex={-1}>
              Importação concluída
            </DialogTitle>
            <DialogDescription>
              {keepReviewMonth
                ? "Volte ao mês para conferir os registros."
                : reviewMonth
                  ? "Abra os lançamentos do mês para revisar o que entrou."
                  : "Não há novos lançamentos para revisar."}
            </DialogDescription>
          </DialogHeader>
          {keepReviewMonth &&
            !receipt.entriesByMonth[keepReviewMonth]?.length && (
              <p className="text-sm text-muted-foreground">
                Este extrato não trouxe novos lançamentos para o mês em revisão.
              </p>
            )}
          {!keepReviewMonth && reviewMonth && renderMonthSummary && (
            <section
              aria-label="Primeiro olhar do mês"
              className="space-y-3 rounded-lg border bg-muted/20 p-4"
            >
              <div className="space-y-1.5">
                <Label htmlFor="financial-import-receipt-month">
                  Mês dos registros
                </Label>
                <Select
                  value={reviewMonth}
                  onValueChange={setSelectedReviewMonth}
                >
                  <SelectTrigger
                    id="financial-import-receipt-month"
                    className="min-h-11"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {importedMonths.map((period) => (
                      <SelectItem key={period} value={period}>
                        {new Intl.DateTimeFormat("pt-BR", {
                          month: "long",
                          year: "numeric",
                          timeZone: "UTC",
                        }).format(new Date(period + "-01T00:00:00Z"))}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {renderMonthSummary(reviewMonth)}
            </section>
          )}
          {deferredCount > 0 && (
            <p className="text-sm text-muted-foreground">
              Para conferir os lançamentos que ficaram de fora, envie o mesmo
              extrato novamente.
            </p>
          )}
          <dl className="divide-y rounded-lg border px-4 text-sm">
            <div className="flex items-center justify-between gap-4 py-3">
              <dt>Novos lançamentos</dt>
              <dd className="text-xl font-semibold tabular-nums">
                {receipt.importedCount}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt>Já existiam ou foram associados</dt>
              <dd className="font-semibold tabular-nums">
                {receipt.alreadyImportedCount + receipt.duplicateCount}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt>Dos novos, para revisar</dt>
              <dd className="font-semibold tabular-nums">
                {receipt.pendingReviewCount}
              </dd>
            </div>
          </dl>
          <DialogFooter>
            {!keepReviewMonth && reviewMonth ? (
              <Button
                type="button"
                className="min-h-11"
                onClick={() => {
                  const review = {
                    month: reviewMonth,
                    entriesByMonth: receipt.entriesByMonth,
                  };
                  const statement = receiptStatement.current;
                  if (
                    statement &&
                    statement.month === reviewMonth &&
                    statement.expiresAt > Date.now()
                  )
                    onReview(review, statement);
                  else onReview(review);
                  handleOpenChange(false);
                }}
              >
                Conferir lançamentos
              </Button>
            ) : (
              <Button
                type="button"
                className="min-h-11"
                onClick={() => handleOpenChange(false)}
              >
                {keepReviewMonth ? "Voltar ao mês" : "Fechar"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="box-border max-h-[92dvh] w-[calc(100vw-1rem)] min-w-0 max-w-4xl overflow-x-hidden overflow-y-auto overscroll-contain sm:w-[calc(100vw-2rem)]">
        <DialogHeader>
          {statementSource === "INTER" ? (
            <div className="rounded-xl bg-[#ff7a12] px-4 py-4 text-[#241105] sm:flex sm:items-center sm:justify-between sm:gap-5 sm:px-6">
              <span className="inline-flex rounded-lg bg-white p-2.5 align-middle">
                <Image
                  src="/brands/inter/logo.jpg"
                  alt=""
                  width={132}
                  height={34}
                  style={{ height: "auto" }}
                  unoptimized
                />
              </span>
              <DialogTitle className="mt-2 text-base sm:mt-0">
                Importar extrato do Inter
              </DialogTitle>
            </div>
          ) : (
            <DialogTitle>Importar extrato</DialogTitle>
          )}
          {statementSource === "GENERAL" &&
            preview?.detectedBank === "INTER" && (
              <p className="w-fit rounded-full bg-orange-100 px-2.5 py-1 text-xs font-medium text-orange-900 dark:bg-orange-950 dark:text-orange-200">
                Formato compatível com Inter
              </p>
            )}
        </DialogHeader>
        {onOpenReconciliation && !file && (
          <Button
            type="button"
            variant="link"
            className="min-h-11 justify-self-start px-0"
            onClick={() => {
              handleOpenChange(false);
              onOpenReconciliation();
            }}
          >
            Conferir extratos
          </Button>
        )}
        <fieldset disabled={confirming} className="min-w-0 space-y-3">
          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label="Banco do extrato"
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-pressed={statementSource === "INTER"}
              onClick={() => setStatementSource("INTER")}
              className={
                statementSource === "INTER"
                  ? "border-orange-600 text-orange-900 dark:text-orange-200"
                  : undefined
              }
            >
              Inter
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-pressed={statementSource === "GENERAL"}
              className={
                statementSource === "GENERAL"
                  ? "border-primary bg-primary/10 font-semibold"
                  : undefined
              }
              onClick={() => setStatementSource("GENERAL")}
            >
              Qualquer banco
            </Button>
          </div>
          <label className="relative flex min-w-0 cursor-pointer flex-wrap items-center gap-3 rounded-lg border border-dashed p-3 text-sm focus-within:ring-2 focus-within:ring-ring hover:bg-muted/40 sm:flex-nowrap sm:p-4">
            <FileSpreadsheet className="size-5 shrink-0 text-primary" />
            <span className="min-w-0 flex-1 break-words">
              {file?.name ??
                `Escolha um arquivo CSV, XLS ou XLSX (até ${IMPORT_UPLOAD_LIMIT_LABEL} e 500 linhas).`}
            </span>
            <input
              type="file"
              accept=".csv,.xls,.xlsx"
              aria-label="Selecionar extrato CSV, XLS ou XLSX"
              className="sr-only"
              aria-describedby={
                sizeError ? "statement-import-size-error" : undefined
              }
              onChange={(event) => {
                const selected = event.target.files?.[0];
                event.target.value = "";
                void chooseFile(selected ?? null);
              }}
            />
            <span className="ml-auto shrink-0 text-primary">
              Selecionar arquivo
            </span>
          </label>
          {sizeError && (
            <p
              id="statement-import-size-error"
              role="alert"
              className="text-sm text-destructive"
            >
              {IMPORT_UPLOAD_TOO_LARGE}
            </p>
          )}
          {previewError && (
            <div
              role="alert"
              className="space-y-1 rounded-md border p-3 text-sm"
            >
              <p className="font-medium">{previewError}</p>
              <p className="text-muted-foreground">
                Selecione outro arquivo ou tente novamente.
              </p>
            </div>
          )}
          {loading && (
            <p role="status" className="text-sm text-muted-foreground">
              Lendo e conferindo o arquivo…
            </p>
          )}
          {reviewRows.length > 0 && (
            <section className="space-y-3">
              <div className="space-y-2">
                {!accountOptionsOpen && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setAccountOptionsOpen(true)}
                  >
                    Vincular a uma conta (opcional)
                  </Button>
                )}
                {accountOptionsOpen && (
                  <>
                    <label className="block space-y-1 text-sm">
                      Conta para comparação
                      <Select
                        value={accountChoice}
                        onValueChange={(value) => {
                          setAccountChoice(value);
                          setAccountAlias(
                            value.startsWith("saved:")
                              ? value.slice(6)
                              : value === "suggested"
                                ? suggestedAlias
                                : "",
                          );
                        }}
                      >
                        <SelectTrigger aria-label="Conta para comparação">
                          <SelectValue placeholder="Escolher conta" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="unknown">
                            Continuar sem vincular
                          </SelectItem>
                          {(preview?.accountAliases ?? []).map((alias) => (
                            <SelectItem key={alias} value={`saved:${alias}`}>
                              {alias}
                            </SelectItem>
                          ))}
                          {preview?.detectedAccountLabel && (
                            <SelectItem value="suggested">
                              Usar conta sugerida: {suggestedAlias}
                            </SelectItem>
                          )}
                          <SelectItem value="new">
                            Adicionar outra conta
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </label>
                    {accountChoice === "new" && (
                      <label className="block space-y-1 text-sm">
                        Nome para reconhecer esta conta nos próximos extratos
                        <Input
                          value={accountAlias}
                          onChange={(event) => {
                            setAccountAlias(event.target.value);
                          }}
                          maxLength={80}
                          placeholder="Ex.: Conta principal"
                          aria-label="Nome para reconhecer esta conta"
                          aria-invalid={missingNewAccountLabel}
                        />
                        {missingNewAccountLabel && (
                          <span className="block text-xs text-destructive">
                            Informe um nome para reconhecer esta conta.
                          </span>
                        )}
                      </label>
                    )}
                  </>
                )}
              </div>
              {!reviewOpen && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setReviewOpen(true)}
                >
                  {pendingReviewRows.length
                    ? "Revisar lançamentos"
                    : "Ver lançamentos"}
                </Button>
              )}
              {reviewOpen && (
                <div
                  className="space-y-3"
                  id="statement-import-review"
                  data-testid="statement-import-review"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/20 p-3">
                    <div className="text-xs text-muted-foreground">
                      <p className="text-sm font-medium text-foreground">
                        {showingAllRows
                          ? `Todas as linhas (${reviewRows.length})`
                          : `Foco na revisão (${exceptionRows.length} de ${reviewRows.length} linhas)`}
                      </p>
                    </div>
                    {canFocusReview && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setShowAllRows((all) => !all);
                          setRowLimit(8);
                        }}
                      >
                        {showingAllRows
                          ? "Voltar à revisão"
                          : "Ver todas as linhas"}
                      </Button>
                    )}
                  </div>
                  {showingAllRows && alreadyImportedRows.length > 0 && (
                    <Collapsible className="rounded-md border text-sm">
                      <CollapsibleTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          className="group min-h-11 w-full justify-between px-3"
                        >
                          Linhas já importadas ({alreadyImportedRows.length})
                          <ChevronDown
                            aria-hidden="true"
                            className="transition-transform group-data-[state=open]:rotate-180 motion-reduce:transition-none"
                          />
                        </Button>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <ul className="max-h-32 list-disc space-y-1 overflow-y-auto px-3 pb-3 pl-7 text-xs text-muted-foreground">
                          {alreadyImportedRows.map((row) => (
                            <li key={row.sourceRow} className="break-words">
                              Linha {row.sourceRow}: {row.description}
                            </li>
                          ))}
                        </ul>
                      </CollapsibleContent>
                    </Collapsible>
                  )}
                  <div className="hidden overflow-x-hidden rounded-md border xl:block">
                    <table className="w-full table-fixed text-sm">
                      <thead className="sticky top-0 bg-muted">
                        <tr>
                          <th className="w-16 p-2 text-left font-medium">
                            Importar
                          </th>
                          <th className="w-[22%] p-2 text-left font-medium">
                            Descrição
                          </th>
                          <th className="w-28 p-2 text-left font-medium">
                            Tipo
                          </th>
                          <th className="w-28 p-2 text-left font-medium">
                            Data
                          </th>
                          <th className="w-28 p-2 text-left font-medium">
                            Valor
                          </th>
                          <th className="w-36 p-2 text-left font-medium">
                            Categoria
                          </th>
                          <th className="p-2 text-left font-medium">Revisão</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleRows.map((row) => {
                          const rowErrors = [...row.errors];
                          if (
                            row.included &&
                            !row.categoryId &&
                            !row.manualDuplicateEntryId &&
                            !row.accountDuplicateEntryId
                          )
                            rowErrors.push("Escolha uma categoria.");
                          if (
                            row.included &&
                            row.accountDuplicateEntryId &&
                            !accountAlias.trim()
                          )
                            rowErrors.push(
                              "Informe a conta deste extrato para vincular a movimentação.",
                            );
                          const compatibleCategories = activeCategories.filter(
                            (category) => category.kind === row.kind,
                          );
                          return (
                            <tr
                              key={row.sourceRow}
                              className="border-t align-top"
                            >
                              <td className="p-2">
                                <Checkbox
                                  checked={row.included}
                                  onCheckedChange={(checked) =>
                                    updateRow(row, {
                                      included: checked === true,
                                    })
                                  }
                                  aria-label={`Importar linha ${row.sourceRow}`}
                                />
                              </td>
                              <td className="p-2">
                                <Input
                                  value={row.description}
                                  onChange={(event) => {
                                    const description = event.target.value;
                                    updateRow(row, {
                                      description,
                                      errors:
                                        description.trim() &&
                                        description.length <= 120
                                          ? row.errors.filter(
                                              (message) =>
                                                message !==
                                                  "Informe a descrição." &&
                                                message !==
                                                  "A descrição deve ter até 120 caracteres.",
                                            )
                                          : row.errors,
                                    });
                                  }}
                                  aria-label={`Descrição da linha ${row.sourceRow}`}
                                />
                              </td>
                              <td className="p-2">
                                <Select
                                  value={row.kind ?? ""}
                                  onValueChange={(value: Kind) =>
                                    updateRow(row, {
                                      kind: value,
                                      errors: row.errors.filter(
                                        (message) =>
                                          !message.includes(
                                            "débito ou crédito",
                                          ) &&
                                          !message.includes(
                                            "débito e crédito",
                                          ) &&
                                          !message.includes(
                                            "tipo deste lançamento",
                                          ) &&
                                          !message.includes(
                                            "pode ser pagamento de fatura",
                                          ),
                                      ),
                                    })
                                  }
                                >
                                  <SelectTrigger
                                    aria-label={`Tipo da linha ${row.sourceRow}`}
                                  >
                                    <SelectValue placeholder="Tipo" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="INCOME">
                                      Entrada
                                    </SelectItem>
                                    <SelectItem value="EXPENSE">
                                      Saída
                                    </SelectItem>
                                  </SelectContent>
                                </Select>
                              </td>
                              <td className="p-2">
                                <Input
                                  value={formatDateForDisplay(row.actualDate)}
                                  placeholder="dd/mm/aaaa"
                                  onChange={(event) =>
                                    updateDate(row, event.target.value)
                                  }
                                  aria-label={`Data da linha ${row.sourceRow}`}
                                />
                              </td>
                              <td className="p-2">
                                <Input
                                  inputMode="decimal"
                                  value={
                                    row.amount === null
                                      ? ""
                                      : String(row.amount)
                                  }
                                  onChange={(event) => {
                                    const value = Number(
                                      event.target.value.replace(",", "."),
                                    );
                                    const amount =
                                      event.target.value === "" ||
                                      !Number.isFinite(value) ||
                                      value <= 0
                                        ? null
                                        : Math.round(value * 100) / 100;
                                    updateRow(row, {
                                      amount,
                                      errors: amount
                                        ? row.errors.filter((message) =>
                                            message.startsWith(
                                              "Confira os valores de débito",
                                            ) ||
                                            message.startsWith(
                                              "Confira o valor",
                                            ) ||
                                            message.startsWith(
                                              "O valor precisa",
                                            )
                                              ? false
                                              : true,
                                          )
                                        : row.errors,
                                    });
                                  }}
                                  aria-label={`Valor da linha ${row.sourceRow}`}
                                />
                              </td>
                              <td className="p-2">
                                <FinancialCategoryPicker
                                  label={`Categoria da linha ${row.sourceRow}`}
                                  categories={compatibleCategories}
                                  value={row.categoryId}
                                  onValueChange={(value) =>
                                    updateRow(row, { categoryId: value })
                                  }
                                  disabled={!row.kind}
                                  placeholder="Selecione"
                                />
                                <PreviewReviewHints row={row} />
                              </td>
                              <td className="break-words p-2 text-xs">
                                {row.possibleDuplicate &&
                                  duplicateWillBeIgnored(row) && (
                                    <p className="mb-2 font-medium text-muted-foreground">
                                      Será ignorada como duplicidade.
                                    </p>
                                  )}
                                {requiresDuplicateReview(row) && (
                                  <div className="mb-2 space-y-1">
                                    <p className="font-medium text-muted-foreground">
                                      Possível repetição
                                    </p>
                                    {row.manualDuplicateCandidates.length ===
                                      0 && (
                                      <Select
                                        value={
                                          row.confirmedDistinct
                                            ? "DISTINCT"
                                            : row.accountDuplicateEntryId
                                        }
                                        onValueChange={(value) =>
                                          updateRow(row, {
                                            accountDuplicateEntryId:
                                              value === "DISTINCT" ? "" : value,
                                            confirmedDistinct:
                                              value === "DISTINCT",
                                          })
                                        }
                                      >
                                        <SelectTrigger
                                          aria-label={`Revisão da duplicidade da linha ${row.sourceRow}`}
                                        >
                                          <SelectValue placeholder="Revisar" />
                                        </SelectTrigger>
                                        <SelectContent>
                                          {row.accountDuplicateCandidates
                                            .filter(
                                              (candidate) =>
                                                !candidate.accountAlias.trim(),
                                            )
                                            .map((candidate) => (
                                              <SelectItem
                                                key={candidate.entryId}
                                                value={candidate.entryId}
                                              >
                                                É a mesma movimentação sem conta
                                                identificada
                                              </SelectItem>
                                            ))}
                                          <SelectItem value="DISTINCT">
                                            É um movimento diferente
                                          </SelectItem>
                                        </SelectContent>
                                      </Select>
                                    )}
                                  </div>
                                )}
                                {row.manualDuplicateCandidates.length > 0 && (
                                  <div className="mb-2 space-y-1">
                                    <p className="font-medium text-muted-foreground">
                                      Pode ser um movimento manual já
                                      registrado.
                                    </p>
                                    <Select
                                      value={
                                        row.confirmedDistinct
                                          ? "DISTINCT"
                                          : row.manualDuplicateEntryId
                                      }
                                      onValueChange={(value) =>
                                        updateRow(row, {
                                          manualDuplicateEntryId:
                                            value === "DISTINCT" ? "" : value,
                                          confirmedDistinct:
                                            value === "DISTINCT",
                                        })
                                      }
                                    >
                                      <SelectTrigger
                                        aria-label={`Possível duplicidade da linha ${row.sourceRow}`}
                                      >
                                        <SelectValue placeholder="Revisar" />
                                      </SelectTrigger>
                                      <SelectContent>
                                        {row.manualDuplicateCandidates.map(
                                          (candidate) => (
                                            <SelectItem
                                              key={candidate.id}
                                              value={candidate.id}
                                            >
                                              É o mesmo: {candidate.description}
                                            </SelectItem>
                                          ),
                                        )}
                                        <SelectItem value="DISTINCT">
                                          São movimentos diferentes
                                        </SelectItem>
                                      </SelectContent>
                                    </Select>
                                  </div>
                                )}
                                {row.reversalReview && (
                                  <p className="mb-2 font-medium text-amber-700">
                                    Possível estorno ou reembolso. Será salvo
                                    para revisão, sem contar como renda.
                                  </p>
                                )}
                                {rowErrors.map((message) => (
                                  <p key={message} className="text-destructive">
                                    {message}
                                  </p>
                                ))}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="space-y-2 overflow-x-hidden xl:hidden">
                    {visibleRows.map((row) => {
                      const rowErrors = [...row.errors];
                      if (
                        row.included &&
                        !row.categoryId &&
                        !row.manualDuplicateEntryId &&
                        !row.accountDuplicateEntryId
                      )
                        rowErrors.push("Escolha uma categoria.");
                      if (
                        row.included &&
                        row.accountDuplicateEntryId &&
                        !accountAlias.trim()
                      )
                        rowErrors.push(
                          "Informe a conta deste extrato para vincular a movimentação.",
                        );
                      const compatibleCategories = activeCategories.filter(
                        (category) => category.kind === row.kind,
                      );
                      return (
                        <article
                          key={row.sourceRow}
                          className="min-w-0 space-y-3 rounded-md border p-3"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <Checkbox
                              checked={row.included}
                              onCheckedChange={(checked) =>
                                updateRow(row, {
                                  included: checked === true,
                                })
                              }
                              aria-label={`Importar linha ${row.sourceRow}`}
                            />
                            <p className="min-w-0 flex-1 text-sm font-medium">
                              Linha {row.sourceRow}
                            </p>
                          </div>
                          {requiresDuplicateReview(row) && (
                            <label className="block space-y-1 text-xs text-muted-foreground">
                              Possível repetição
                              {row.manualDuplicateCandidates.length === 0 && (
                                <Select
                                  value={
                                    row.confirmedDistinct
                                      ? "DISTINCT"
                                      : row.accountDuplicateEntryId
                                  }
                                  onValueChange={(value) =>
                                    updateRow(row, {
                                      accountDuplicateEntryId:
                                        value === "DISTINCT" ? "" : value,
                                      confirmedDistinct: value === "DISTINCT",
                                    })
                                  }
                                >
                                  <SelectTrigger
                                    aria-label={`Revisão da duplicidade da linha ${row.sourceRow}`}
                                  >
                                    <SelectValue placeholder="Escolher ação" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {row.accountDuplicateCandidates
                                      .filter(
                                        (candidate) =>
                                          !candidate.accountAlias.trim(),
                                      )
                                      .map((candidate) => (
                                        <SelectItem
                                          key={candidate.entryId}
                                          value={candidate.entryId}
                                        >
                                          É a mesma movimentação sem conta
                                          identificada
                                        </SelectItem>
                                      ))}
                                    <SelectItem value="DISTINCT">
                                      É um movimento diferente
                                    </SelectItem>
                                  </SelectContent>
                                </Select>
                              )}
                            </label>
                          )}
                          <label className="block space-y-1 text-xs text-muted-foreground">
                            Descrição
                            <Input
                              value={row.description}
                              onChange={(event) => {
                                const description = event.target.value;
                                updateRow(row, {
                                  description,
                                  errors:
                                    description.trim() &&
                                    description.length <= 120
                                      ? row.errors.filter(
                                          (message) =>
                                            message !==
                                              "Informe a descrição." &&
                                            message !==
                                              "A descrição deve ter até 120 caracteres.",
                                        )
                                      : row.errors,
                                });
                              }}
                              aria-label={`Descrição da linha ${row.sourceRow}`}
                            />
                          </label>
                          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                            <label className="min-w-0 space-y-1 text-xs text-muted-foreground">
                              Tipo
                              <Select
                                value={row.kind ?? ""}
                                onValueChange={(value: Kind) =>
                                  updateRow(row, {
                                    kind: value,
                                    errors: row.errors.filter(
                                      (message) =>
                                        !message.includes(
                                          "débito ou crédito",
                                        ) &&
                                        !message.includes("débito e crédito") &&
                                        !message.includes(
                                          "tipo deste lançamento",
                                        ) &&
                                        !message.includes(
                                          "pode ser pagamento de fatura",
                                        ),
                                    ),
                                  })
                                }
                              >
                                <SelectTrigger
                                  aria-label={`Tipo da linha ${row.sourceRow}`}
                                >
                                  <SelectValue placeholder="Tipo" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="INCOME">
                                    Entrada
                                  </SelectItem>
                                  <SelectItem value="EXPENSE">Saída</SelectItem>
                                </SelectContent>
                              </Select>
                            </label>
                            <label className="min-w-0 space-y-1 text-xs text-muted-foreground">
                              Data
                              <Input
                                value={formatDateForDisplay(row.actualDate)}
                                placeholder="dd/mm/aaaa"
                                onChange={(event) =>
                                  updateDate(row, event.target.value)
                                }
                                aria-label={`Data da linha ${row.sourceRow}`}
                              />
                            </label>
                            <label className="min-w-0 space-y-1 text-xs text-muted-foreground">
                              Valor
                              <Input
                                inputMode="decimal"
                                value={
                                  row.amount === null ? "" : String(row.amount)
                                }
                                onChange={(event) => {
                                  const value = Number(
                                    event.target.value.replace(",", "."),
                                  );
                                  const amount =
                                    event.target.value === "" ||
                                    !Number.isFinite(value) ||
                                    value <= 0
                                      ? null
                                      : Math.round(value * 100) / 100;
                                  updateRow(row, {
                                    amount,
                                    errors: amount
                                      ? row.errors.filter(
                                          (message) =>
                                            !message.startsWith(
                                              "Confira os valores de débito",
                                            ) &&
                                            !message.startsWith(
                                              "Confira o valor",
                                            ) &&
                                            !message.startsWith(
                                              "O valor precisa",
                                            ),
                                        )
                                      : row.errors,
                                  });
                                }}
                                aria-label={`Valor da linha ${row.sourceRow}`}
                              />
                            </label>
                            <label className="min-w-0 space-y-1 text-xs text-muted-foreground">
                              Categoria
                              <FinancialCategoryPicker
                                label={`Categoria da linha ${row.sourceRow}`}
                                categories={compatibleCategories}
                                value={row.categoryId}
                                onValueChange={(value) =>
                                  updateRow(row, { categoryId: value })
                                }
                                disabled={!row.kind}
                                placeholder="Selecione"
                              />
                              <PreviewReviewHints row={row} />
                            </label>
                          </div>
                          {row.manualDuplicateCandidates.length > 0 && (
                            <label className="block space-y-1 text-xs text-muted-foreground">
                              Possível duplicidade
                              <Select
                                value={
                                  row.confirmedDistinct
                                    ? "DISTINCT"
                                    : row.manualDuplicateEntryId
                                }
                                onValueChange={(value) =>
                                  updateRow(row, {
                                    manualDuplicateEntryId:
                                      value === "DISTINCT" ? "" : value,
                                    confirmedDistinct: value === "DISTINCT",
                                  })
                                }
                              >
                                <SelectTrigger
                                  aria-label={`Possível duplicidade da linha ${row.sourceRow}`}
                                >
                                  <SelectValue placeholder="Revise esta possibilidade" />
                                </SelectTrigger>
                                <SelectContent>
                                  {row.manualDuplicateCandidates.map(
                                    (candidate) => (
                                      <SelectItem
                                        key={candidate.id}
                                        value={candidate.id}
                                      >
                                        É o mesmo: {candidate.description}
                                      </SelectItem>
                                    ),
                                  )}
                                  <SelectItem value="DISTINCT">
                                    São movimentos diferentes
                                  </SelectItem>
                                </SelectContent>
                              </Select>
                            </label>
                          )}
                          {row.possibleDuplicate &&
                            duplicateWillBeIgnored(row) && (
                              <p className="mb-2 font-medium text-muted-foreground">
                                Será ignorada como duplicidade.
                              </p>
                            )}
                          {rowErrors.map((message) => (
                            <p
                              key={message}
                              className="text-xs text-destructive"
                            >
                              {message}
                            </p>
                          ))}
                          {row.reversalReview && (
                            <p className="text-xs font-medium text-amber-700">
                              Possível estorno/reembolso. Não será renda até ser
                              conferido.
                            </p>
                          )}
                        </article>
                      );
                    })}
                  </div>
                  {rowsForReview.length > rowLimit && (
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11 w-full"
                      onClick={() => setRowLimit((limit) => limit + 8)}
                    >
                      Mostrar mais ({rowsForReview.length - rowLimit})
                    </Button>
                  )}
                  <label className="flex items-start gap-2 rounded-md border p-3 text-sm">
                    <Checkbox
                      checked={rememberCategories}
                      onCheckedChange={(checked) =>
                        setRememberCategories(checked === true)
                      }
                    />
                    <span>
                      <span className="block font-medium">
                        Lembrar minhas categorias para próximos extratos
                      </span>
                    </span>
                  </label>
                </div>
              )}
            </section>
          )}
        </fieldset>
        {confirming && (
          <p role="status" className="text-sm text-muted-foreground">
            Importando… Aguarde a confirmação.
          </p>
        )}
        {confirmationError && (
          <div role="alert" className="space-y-1 text-sm text-destructive">
            <p>{confirmationError}</p>
            <p>Confira seus lançamentos antes de tentar novamente.</p>
          </div>
        )}
        <DialogFooter className="sticky -bottom-6 z-10 min-w-0 flex-wrap gap-2 border-t bg-background pt-3 pb-2 sm:space-x-0">
          {reviewRows.length > 0 &&
            (missingNewAccountLabel ||
              pendingReviewRows.length > 0 ||
              !importableCount) && (
              <p role="status" className="w-full text-sm text-muted-foreground">
                {missingNewAccountLabel
                  ? "Informe o nome da conta para continuar."
                  : !importableCount && !hasExplicitAssociation
                    ? zeroReadyMessage
                    : pendingReviewRows.length === 1
                      ? "1 lançamento não entra nesta importação."
                      : `${pendingReviewRows.length} lançamentos não entram nesta importação.`}
              </p>
            )}
          <Button
            type="button"
            variant="outline"
            disabled={confirming}
            onClick={() => handleOpenChange(false)}
          >
            Cancelar
          </Button>
          {reviewRows.length > 0 && (
            <Button
              type="button"
              onClick={() => void confirm(preview!)}
              disabled={
                confirming ||
                loading ||
                missingNewAccountLabel ||
                (!importableCount && !hasExplicitAssociation)
              }
            >
              {importableCount
                ? pendingReviewRows.length === 0
                  ? "Confirmar importação"
                  : `Importar ${importableCount} ${importableCount === 1 ? "lançamento" : "lançamentos"}`
                : hasExplicitAssociation
                  ? "Confirmar vínculos"
                  : "Importar"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

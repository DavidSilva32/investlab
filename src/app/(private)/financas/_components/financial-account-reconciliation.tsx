"use client";

import { useState } from "react";
import type { ImportedReviewStatement } from "./financial-review-reuse";
import { FinancialMonthReviewConfirmation } from "./financial-month-review-confirmation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  accountKeys,
  lastDayOfReviewMonth,
  reconcileAccountMonth,
  type ReviewEntry,
} from "@/lib/finance-month-review";
import { formatCurrencyCents } from "@/lib/portfolio-money";

export function FinancialAccountReconciliation({
  month,
  entries,
  disabled = false,
  confirmation,
}: {
  month: string;
  entries: ReviewEntry[];
  disabled?: boolean;
  confirmation?: {
    ownerScope: string;
    monthInProgress: boolean;
    onBankImport: () => void;
    onFirstConfirmed?: (account: string) => void;
    importedStatement?: ImportedReviewStatement | null;
    onDiscardImportedStatement?: () => void;
  };
}) {
  const monthEntries = entries.filter(
    (entry) => entry.actualDate?.slice(0, 7) === month,
  );
  const accounts = accountKeys(monthEntries);
  const firstDay = month + "-01";
  const lastDay = lastDayOfReviewMonth(month);
  const [accountId, setAccountId] = useState("");
  const [start, setStart] = useState(firstDay);
  const [end, setEnd] = useState(lastDay);
  const [openingBalance, setOpeningBalance] = useState("");
  const [closingBalance, setClosingBalance] = useState("");
  const [showRows, setShowRows] = useState(false);
  const result = reconcileAccountMonth({
    month,
    entries: monthEntries,
    accountId,
    start,
    end,
    openingBalance,
    closingBalance,
  });

  const account = accounts.find((option) => option.id === accountId)?.label;
  const proof =
    account &&
    start === firstDay &&
    end === lastDay &&
    result?.difference === 0n
      ? { account, openingBalance, closingBalance }
      : null;

  return (
    <Collapsible
      className="space-y-2 border-t pt-2"
      onOpenChange={(open) => {
        if (!open) confirmation?.onDiscardImportedStatement?.();
      }}
    >
      <CollapsibleTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="min-h-11 justify-start px-2"
          disabled={disabled}
        >
          Conferir saldo do extrato
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Compare os saldos em reais com os movimentos registrados nesta conta.
          Os valores informados não são salvos.
        </p>
        {accounts.length === 0 ? (
          <p className="text-sm">
            Nenhuma conta identificada nos lançamentos realizados deste mês.
          </p>
        ) : (
          <>
            <div
              className="grid gap-3 sm:grid-cols-2"
              onChange={() => setShowRows(false)}
            >
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="review-account">Conta</Label>
                <select
                  id="review-account"
                  className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
                  value={accountId}
                  onChange={(e) => {
                    setAccountId(e.currentTarget.value);
                    setOpeningBalance("");
                    setClosingBalance("");
                    setStart(firstDay);
                    setEnd(lastDay);
                    setShowRows(false);
                  }}
                >
                  <option value="">Selecione a conta</option>
                  {accounts.map(({ id, label }) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-0 space-y-1">
                <Label htmlFor="review-start">Data inicial</Label>
                <Input
                  className="min-h-11 min-w-0"
                  id="review-start"
                  type="date"
                  min={firstDay}
                  max={lastDay}
                  value={start}
                  onChange={(e) => setStart(e.currentTarget.value)}
                />
              </div>
              <div className="min-w-0 space-y-1">
                <Label htmlFor="review-end">Data final</Label>
                <Input
                  className="min-h-11 min-w-0"
                  id="review-end"
                  type="date"
                  min={firstDay}
                  max={lastDay}
                  value={end}
                  onChange={(e) => setEnd(e.currentTarget.value)}
                />
              </div>
              <div className="min-w-0 space-y-1">
                <Label htmlFor="review-opening">
                  Saldo inicial do extrato (R$)
                </Label>
                <Input
                  className="min-h-11"
                  id="review-opening"
                  inputMode="decimal"
                  value={openingBalance}
                  placeholder="Ex.: 0,00"
                  onChange={(e) => setOpeningBalance(e.currentTarget.value)}
                />
              </div>
              <div className="min-w-0 space-y-1">
                <Label htmlFor="review-closing">
                  Saldo final do extrato (R$)
                </Label>
                <Input
                  className="min-h-11"
                  id="review-closing"
                  inputMode="decimal"
                  value={closingBalance}
                  placeholder="Ex.: 0,00"
                  onChange={(e) => setClosingBalance(e.currentTarget.value)}
                />
              </div>
            </div>
            {result ? (
              <div className="min-w-0 space-y-2 rounded-lg border p-3">
                <dl className="grid gap-2 sm:grid-cols-3">
                  <div>
                    <dt className="text-sm">
                      Saldo esperado pelos lançamentos
                    </dt>
                    <dd className="break-words font-semibold">
                      {formatCurrencyCents(result.expected)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm">Saldo informado</dt>
                    <dd className="break-words font-semibold">
                      {formatCurrencyCents(result.reported)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm">
                      Diferença (informado − esperado)
                    </dt>
                    <dd className="break-words font-semibold">
                      {result.difference > 0n && "+"}
                      {formatCurrencyCents(result.difference)}
                    </dd>
                  </div>
                </dl>
                <p role="status" className="text-sm">
                  {result.difference === 0n
                    ? "Os valores batem."
                    : "Os valores não batem."}{" "}
                  A comparação não confirma que todos os movimentos do extrato
                  foram registrados.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  aria-expanded={showRows}
                  aria-controls="review-account-entries"
                  onClick={() => setShowRows((x) => !x)}
                >
                  {showRows
                    ? "Ocultar lançamentos"
                    : "Ver lançamentos da conta"}
                </Button>
                {showRows && (
                  <div id="review-account-entries">
                    {result.rows.length > 0 ? (
                      <ul
                        className="divide-y"
                        aria-label="Lançamentos realizados no intervalo da conta"
                      >
                        {result.rows.map(({ entry, signedCents }) => (
                          <li
                            className="flex min-w-0 justify-between gap-2 py-2 text-sm"
                            key={entry.id}
                          >
                            <span className="min-w-0 break-words">
                              {entry.description}
                              <time
                                className="block text-muted-foreground"
                                dateTime={entry.actualDate!}
                              >
                                {entry
                                  .actualDate!.split("-")
                                  .reverse()
                                  .join("/")}
                              </time>
                            </span>
                            <span className="shrink-0 tabular-nums">
                              {formatCurrencyCents(signedCents)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-sm">
                        Nenhum lançamento realizado para essa conta neste
                        intervalo.
                      </p>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Escolha a conta, um intervalo deste mês e informe os dois
                saldos.
              </p>
            )}
          </>
        )}
        {confirmation && (
          <FinancialMonthReviewConfirmation
            key={JSON.stringify([confirmation.ownerScope, month, accountId])}
            {...confirmation}
            month={month}
            selectedAccount={account}
            proof={proof}
          />
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

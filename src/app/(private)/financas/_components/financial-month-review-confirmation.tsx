"use client";

import { CheckCircle2 } from "lucide-react";
import { useId, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import {
  eligibleReviewFile,
  type ImportedReviewStatement,
} from "./financial-review-reuse";

type ReviewStatus = {
  status: "ready" | "confirmed" | "blocked";
  reason?: string;
  account?: string;
};

const endpoint = "/api/finance-review";
type Proof = {
  account: string;
  openingBalance: string;
  closingBalance: string;
};

async function loadReview(
  month: string,
  owner: string,
  options?: {
    proof?: Proof & { statement: File };
    signal?: AbortSignal;
    account?: string;
  },
) {
  const body = new FormData();
  if (options?.proof) {
    body.set("month", month);
    for (const [field, value] of Object.entries(options.proof))
      body.set(field, value);
  }
  const response = options?.proof
    ? await fetch(endpoint, {
        method: "POST",
        body,
        headers: { "x-finance-expected-owner": owner },
        cache: "no-store",
      })
    : await fetch(
        `${endpoint}?${new URLSearchParams({ month, ...(options?.account ? { account: options.account } : {}) })}`,
        {
          cache: "no-store",
          signal: options?.signal,
        },
      );
  const result = (await response.json()) as ReviewStatus;
  if (
    !(
      response.ok ||
      (response.status === 409 && result.status === "blocked")
    ) ||
    !(["ready", "confirmed", "blocked"] as const).includes(result.status)
  ) {
    throw new Error("Conferência indisponível");
  }
  return result;
}

export function FinancialMonthReviewConfirmation({
  month,
  ownerScope,
  monthInProgress,
  onBankImport,
  proof,
  onFirstConfirmed,
  selectedAccount,
  importedStatement,
  onDiscardImportedStatement,
}: {
  month: string;
  ownerScope: string;
  monthInProgress: boolean;
  onBankImport: () => void;
  proof: Proof | null;
  onFirstConfirmed?: (account: string) => void;
  selectedAccount?: string;
  importedStatement?: ImportedReviewStatement | null;
  onDiscardImportedStatement?: () => void;
}) {
  const heading = useId();
  const fileId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [statement, setStatement] = useState<File | null>(null);
  const [fileError, setFileError] = useState(false);
  const reusable =
    importedStatement?.month === month &&
    importedStatement?.account.trim().toLocaleLowerCase("pt-BR") ===
      selectedAccount?.trim().toLocaleLowerCase("pt-BR")
      ? importedStatement
      : undefined;
  const selectedFile = reusable?.file ?? statement;
  const submitted = useRef<(Proof & { statement: File }) | null>(null);
  const pending = useRef(false);
  const client = useQueryClient();
  const queryKey = [
    "finances",
    "inter-month-confirmation",
    ownerScope,
    month,
    selectedAccount,
  ];
  const status = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      loadReview(month, ownerScope, { signal, account: selectedAccount }),
    enabled: !monthInProgress && !!selectedAccount,
    retry: false,
  });
  const confirmation = useMutation({
    mutationFn: async () => {
      const proof = submitted.current;
      submitted.current = null;
      if (!proof) throw new Error("Extrato não selecionado");
      const result = await loadReview(month, ownerScope, { proof });
      if (result.status === "ready")
        throw new Error("Conferência não registrada");
      return result;
    },
    onSuccess: async (result) => {
      if (result.status === "confirmed") {
        setStatement(null);
        await client.cancelQueries({ queryKey });
        client.setQueryData<ReviewStatus>(queryKey, result);
        if (selectedAccount) onFirstConfirmed?.(selectedAccount);
      }
    },
    onSettled: () => {
      pending.current = false;
    },
  });

  return (
    <section
      aria-labelledby={heading}
      data-achievement-blocker={
        selectedFile !== null || confirmation.isPending || undefined
      }
      className="min-w-0 space-y-3 border-t pt-4"
    >
      <h3 id={heading} className="text-sm font-semibold">
        Conferência do mês nesta conta
      </h3>
      <p className="text-sm text-muted-foreground">
        Só vale para esta conta, com extrato do mês inteiro e saldos
        conciliados. O período do arquivo não é validado pelo banco. Não inclui
        outras contas nem a B3.
      </p>
      {monthInProgress ? (
        <p className="text-sm text-muted-foreground">
          Confira o mês depois que ele terminar.
        </p>
      ) : !selectedAccount ? (
        <p className="text-sm text-muted-foreground">
          Escolha uma conta bancária acima para conferir.
        </p>
      ) : status.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          Buscando extratos para este mês…
        </p>
      ) : status.isError ? (
        <>
          <p role="alert" className="text-sm text-destructive">
            Não foi possível verificar o extrato agora.
          </p>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full sm:w-auto"
            disabled={status.isFetching}
            onClick={() => void status.refetch()}
          >
            Tentar novamente
          </Button>
        </>
      ) : status.data.status === "blocked" ? (
        <>
          <p role="status" className="text-sm">
            {status.data.reason ||
              "O extrato completo e conciliado deste mês ainda não foi confirmado."}
          </p>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full sm:w-auto"
            onClick={onBankImport}
          >
            Importar extrato do Inter
          </Button>
        </>
      ) : status.data.status === "confirmed" ? (
        <p
          role="status"
          className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm font-medium"
        >
          <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 break-words">
            {status.data.account
              ? `Mês conferido nesta conta: ${status.data.account}`
              : "Mês conferido nesta conta."}
          </span>
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Confira os saldos do mês inteiro antes de confirmar.
            {status.data.account
              ? ` Extrato registrado: ${status.data.account}.`
              : ""}
          </p>
          {reusable ? (
            <div className="space-y-2">
              <p role="status" className="text-sm">
                O extrato recém-importado só será reenviado ao confirmar, sem
                nova importação.
              </p>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 w-full sm:w-auto"
                disabled={confirmation.isPending}
                onClick={onDiscardImportedStatement}
              >
                Usar outro arquivo
              </Button>
            </div>
          ) : (
            <div className="space-y-1">
              <Label htmlFor={fileId}>Extrato original da conta</Label>
              <Input
                key={status.data.account}
                ref={fileInput}
                id={fileId}
                type="file"
                accept=".csv,.xls,.xlsx"
                className="min-h-11 min-w-0 bg-background"
                disabled={confirmation.isPending}
                aria-describedby={`${fileId}-hint`}
                aria-invalid={fileError || undefined}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0] ?? null;
                  const invalid = file !== null && !eligibleReviewFile(file);
                  setFileError(invalid);
                  setStatement(invalid ? null : file);
                }}
              />
              <p
                id={`${fileId}-hint`}
                className="text-sm text-muted-foreground"
              >
                Use o mesmo CSV, XLS ou XLSX já importado, até 4 MB. O reenvio
                não importa novos dados.
              </p>
              {fileError && (
                <p role="alert" className="text-sm text-destructive">
                  Selecione um extrato não vazio em CSV, XLS ou XLSX, de até 4
                  MB.
                </p>
              )}
            </div>
          )}
          <Button
            type="button"
            className="min-h-11 w-full sm:w-auto"
            disabled={
              !selectedFile ||
              !proof ||
              (!!status.data.account &&
                proof.account.trim().toLocaleLowerCase("pt-BR") !==
                  status.data.account.trim().toLocaleLowerCase("pt-BR")) ||
              confirmation.isPending ||
              status.isFetching
            }
            onClick={() => {
              if (!selectedFile || !proof || pending.current) return;
              if (
                reusable
                  ? reusable.expiresAt <= Date.now()
                  : fileInput.current?.files?.[0] !== selectedFile
              ) {
                if (reusable) onDiscardImportedStatement?.();
                else setStatement(null);
                return;
              }
              pending.current = true;
              submitted.current = { ...proof, statement: selectedFile };
              confirmation.mutate();
            }}
          >
            {confirmation.isPending
              ? "Confirmando…"
              : "Marcar mês como conferido"}
          </Button>
          {confirmation.data?.status === "blocked" && (
            <>
              <p role="status" className="text-sm">
                {confirmation.data.reason ||
                  "Não foi possível comprovar a conciliação do mês."}
              </p>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 w-full sm:w-auto"
                onClick={onBankImport}
              >
                Importar extrato do Inter
              </Button>
            </>
          )}
          {confirmation.isError && (
            <p role="alert" className="text-sm text-destructive">
              Não foi possível confirmar agora. Tente novamente.
            </p>
          )}
        </>
      )}
    </section>
  );
}

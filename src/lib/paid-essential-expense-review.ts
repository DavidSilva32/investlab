import { decimalToCents } from "@/lib/portfolio-money";

export const essentialExpenseChoices = ["essential", "not-essential"] as const;
export type EssentialExpenseChoice = (typeof essentialExpenseChoices)[number];
export type EssentialExpenseSelection = {
  entryId: string;
  classification: EssentialExpenseChoice;
};

export type MonthlyPaidEntry = {
  id: string;
  kind: string;
  account: string | null;
  channel: string;
  paidOn: string | null;
  amount: string | null;
  description: string;
  categoryId: string;
  reviewStatus: string;
  cardSettlementStatus: string | null;
};
export type BankReviewEvidence = {
  account: string;
  statementId: string;
  entryIds: readonly (string | null)[];
  current: boolean;
};
export type PaidEntryRelation = {
  kind: string;
  entryId: string;
  relatedEntryId: string;
};
export type PaidExpenseReviewLine = {
  entryId: string;
  description: string;
  paidOn: string;
  netPaidCents: string;
};
export type PaidExpenseReview =
  | {
      month: string;
      status: "reviewable";
      revision: string;
      choices: EssentialExpenseSelection[];
      confirmed: boolean;
      rows: PaidExpenseReviewLine[];
    }
  | {
      month: string;
      status: "blocked";
      reason: string;
    };

export function paidExpenseAccountKey(account: string | null) {
  return account?.trim().toLowerCase() ?? "";
}

export function deriveVerifiedExpenseLines(input: {
  month: string;
  closedDeclaration: boolean;
  requiredBankAccounts: readonly string[];
  bankReviews: readonly BankReviewEvidence[];
  entries: readonly MonthlyPaidEntry[];
  relations: readonly PaidEntryRelation[];
}) {
  const blocked = (reason: string) => ({ status: "blocked", reason }) as const;
  if (!input.closedDeclaration)
    return blocked(
      "Declare as fontes conhecidas deste mês após conferir as contas em Finanças.",
    );
  if (!input.requiredBankAccounts.length)
    return blocked(
      "Não há conta bancária declarada com conferência comprovada para este mês.",
    );

  const entries = new Map(input.entries.map((entry) => [entry.id, entry]));
  if (entries.size !== input.entries.length)
    return blocked("Há lançamentos repetidos nesta leitura.");

  const covered = new Set<string>();
  for (const account of input.requiredBankAccounts) {
    const key = paidExpenseAccountKey(account);
    const proofs = input.bankReviews.filter(
      (bank) => paidExpenseAccountKey(bank.account) === key,
    );
    if (!key || proofs.length !== 1 || !proofs[0].current)
      return blocked(
        "Uma conta do escopo ainda precisa da conferência atual do extrato completo.",
      );
    const proof = proofs[0];
    const ledger = input.entries.filter(
      (row) =>
        row.channel !== "CARD" &&
        row.paidOn?.slice(0, 7) === input.month &&
        paidExpenseAccountKey(row.account) === key,
    );
    const ids = new Set(proof.entryIds);
    if (
      !ledger.length ||
      ids.size !== proof.entryIds.length ||
      ids.size !== ledger.length ||
      !ledger.every((entry) => ids.has(entry.id))
    )
      return blocked(
        "Os lançamentos mudaram desde a conferência bancária. Confira novamente o extrato completo.",
      );
    for (const row of ledger) {
      if (row.reviewStatus === "REVERSAL_PENDING")
        return blocked(
          "Resolva os estornos pendentes antes de confirmar as despesas.",
        );
      if (decimalToCents(row.amount) === null)
        return blocked("Há lançamento bancário sem valor confirmado no mês.");
      covered.add(row.id);
    }
  }

  const transfers = new Set<string>();
  const refunded = new Map<string, bigint>();
  const creditIds = new Set<string>();
  for (const relation of input.relations) {
    const entry = entries.get(relation.entryId);
    const other = entries.get(relation.relatedEntryId);
    const expense = entry?.kind === "EXPENSE" ? entry : other;
    if (
      !expense ||
      expense.kind !== "EXPENSE" ||
      expense.paidOn?.slice(0, 7) !== input.month
    )
      continue;
    const a = entry ? decimalToCents(entry.amount) : null;
    const b = other ? decimalToCents(other.amount) : null;
    if (
      !entry ||
      !other ||
      entry.id === other.id ||
      !covered.has(entry.id) ||
      !covered.has(other.id) ||
      !a ||
      !b ||
      a <= 0n ||
      b <= 0n ||
      entry.kind === other.kind
    )
      return blocked(
        "Uma transferência ou um estorno precisa de prova nos dois lançamentos para ajustar o total.",
      );
    if (relation.kind === "TRANSFER") {
      if (
        a !== b ||
        paidExpenseAccountKey(entry.account) ===
          paidExpenseAccountKey(other.account) ||
        transfers.has(entry.id) ||
        transfers.has(other.id)
      ) {
        return blocked(
          "Há uma transferência com vínculo ou valor inconsistente.",
        );
      }
      transfers.add(entry.id);
      transfers.add(other.id);
    } else if (relation.kind === "REVERSAL") {
      if (
        entry.kind !== "INCOME" ||
        other.kind !== "EXPENSE" ||
        paidExpenseAccountKey(entry.account) !==
          paidExpenseAccountKey(other.account) ||
        creditIds.has(entry.id)
      ) {
        return blocked("Há um estorno com vínculo inconsistente.");
      }
      creditIds.add(entry.id);
      refunded.set(other.id, (refunded.get(other.id) ?? 0n) + a);
    } else {
      return blocked(
        "Uma relação entre lançamentos ainda não pode ser usada como prova.",
      );
    }
  }

  const rows: PaidExpenseReviewLine[] = [];
  for (const entry of input.entries) {
    if (entry.kind !== "EXPENSE") continue;
    if (
      entry.channel === "CARD" ||
      entry.cardSettlementStatus === "AGGREGATE" ||
      entry.cardSettlementStatus === "LINKED"
    )
      return blocked(
        "Um gasto ou pagamento de cartão deste mês ainda não tem compras pagas individualmente comprovadas.",
      );
    if (
      !entry.paidOn ||
      !covered.has(entry.id) ||
      entry.paidOn.slice(0, 7) !== input.month
    )
      return blocked(
        "Uma despesa registrada ficou sem data de pagamento ou sem vínculo com extrato conferido.",
      );
    const gross = decimalToCents(entry.amount);
    if (gross === null || gross <= 0n)
      return blocked("Uma despesa deste mês ficou sem valor pago comprovado.");
    const refund = refunded.get(entry.id) ?? 0n;
    if (refund > gross || (refund > 0n && transfers.has(entry.id)))
      return blocked(
        "O estorno ou vínculo de uma despesa não bate com o valor registrado.",
      );
    if (transfers.has(entry.id) || refund === gross) continue;
    rows.push({
      entryId: entry.id,
      description: entry.description,
      paidOn: entry.paidOn,
      netPaidCents: (gross - refund).toString(),
    });
  }
  if (!rows.length)
    return blocked(
      "Não há despesa paga individual para classificar neste mês.",
    );
  return {
    status: "reviewable",
    rows: rows.sort(
      (a, b) =>
        a.paidOn.localeCompare(b.paidOn) || a.entryId.localeCompare(b.entryId),
    ),
  } as const;
}

export function tallyConfirmedEssentialChoices(
  rows: readonly PaidExpenseReviewLine[],
  choices: readonly EssentialExpenseSelection[],
) {
  const selected = new Map(
    choices.map((item) => [item.entryId, item.classification]),
  );
  if (selected.size !== choices.length || selected.size !== rows.length)
    return null;
  let total = 0n;
  for (const row of rows) {
    const classification = selected.get(row.entryId);
    if (classification !== "essential" && classification !== "not-essential")
      return null;
    if (classification === "essential") total += BigInt(row.netPaidCents);
  }
  return total;
}

import {
  lastDayOfReviewMonth,
  parseReviewedBalance,
  validFinanceReviewMonth,
} from "@/lib/finance-month-review";
import { decimalToCents } from "@/lib/portfolio-money";

type ParsedRow = {
  sourceRow: number;
  kind: "INCOME" | "EXPENSE" | null;
  actualDate: string | null;
  amount: number | null;
  errors: string[];
};
type LedgerRow = {
  id: string;
  kind: string;
  actualDate: string | null;
  actualAmount: string | null;
  reviewStatus: string | null;
};
export type FinanceReviewResult = {
  status: "ready" | "confirmed" | "blocked";
  reason?: string;
  account?: string;
};

export const blockedReview = (reason: string): FinanceReviewResult => ({
  status: "blocked",
  reason,
});

export function isEndedReviewMonth(month: string, today: string) {
  return validFinanceReviewMonth(month) && month < today.slice(0, 7);
}

export function verifyMonthReviewProof(input: {
  month: string;
  period: { start: string; end: string } | null;
  rows: ParsedRow[];
  links: { sourceRow: number; entryId: string | null }[];
  ledger: LedgerRow[];
  openingBalance: string;
  closingBalance: string;
}): FinanceReviewResult {
  const first = input.month + "-01";
  const last = lastDayOfReviewMonth(input.month);
  if (input.period?.start !== first || input.period.end !== last)
    return blockedReview(
      "Use um extrato que declare o período completo, do primeiro ao último dia do mês.",
    );
  if (
    !input.rows.length ||
    input.rows.some(
      (row) =>
        row.errors.length ||
        !row.kind ||
        !row.actualDate ||
        row.actualDate < first ||
        row.actualDate > last ||
        row.amount === null,
    )
  )
    return blockedReview(
      "O extrato está vazio, tem linhas não reconhecidas ou movimentos fora do mês. Confira o arquivo original.",
    );
  if (input.ledger.some((entry) => entry.reviewStatus === "REVERSAL_PENDING"))
    return blockedReview(
      "Resolva os estornos pendentes desta conta em Finanças antes de confirmar.",
    );
  const links = new Map(
    input.links.map((link) => [link.sourceRow, link.entryId]),
  );
  const entries = new Map(input.ledger.map((row) => [row.id, row]));
  const ids = new Set<string>();
  const opening = parseReviewedBalance(input.openingBalance);
  const closing = parseReviewedBalance(input.closingBalance);
  if (opening === null || closing === null)
    return blockedReview("Informe os dois saldos como aparecem no extrato.");
  let expected = opening;
  for (const row of input.rows) {
    const id = links.get(row.sourceRow);
    const entry = id ? entries.get(id) : undefined;
    const cents = decimalToCents(row.amount!.toFixed(2));
    if (
      !id ||
      !entry ||
      ids.has(id) ||
      entry.kind !== row.kind ||
      entry.actualDate !== row.actualDate ||
      cents === null ||
      decimalToCents(entry.actualAmount) !== cents
    ) {
      return blockedReview(
        "Há lançamentos ausentes, duplicados ou diferentes do arquivo nesta conta. Corrija os lançamentos ou complete a importação e tente novamente.",
      );
    }
    ids.add(id);
    expected += row.kind === "INCOME" ? cents : -cents;
  }
  if (
    input.links.length !== input.rows.length ||
    input.ledger.length !== ids.size
  ) {
    return blockedReview(
      "Há lançamentos a mais ou sem vínculo com o arquivo nesta conta. Confira os lançamentos do mês e tente novamente.",
    );
  }
  if (expected !== closing)
    return blockedReview(
      "O saldo final informado não bate com os movimentos registrados. Confira os saldos e os lançamentos antes de confirmar.",
    );
  return { status: "ready" };
}

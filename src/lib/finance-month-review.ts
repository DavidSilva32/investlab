import { decimalToCents } from "@/lib/portfolio-money";

export function validFinanceReviewMonth(month: string) {
  return /^(19[0-9]{2}|20[0-9]{2})-(0[1-9]|1[0-2])$/.test(month);
}

export function monthAfter(month: string) {
  const date = new Date(month + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + 1);
  return date.toISOString().slice(0, 7);
}

export function lastDayOfReviewMonth(month: string) {
  const end = new Date(monthAfter(month) + "-01T00:00:00Z");
  end.setUTCDate(0);
  return end.toISOString().slice(0, 10);
}

function validReviewDay(day: string, month: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    day.slice(0, 7) === month &&
    day >= month + "-01" &&
    day <= lastDayOfReviewMonth(month)
  );
}

export type ReviewEntry = {
  id: string;
  description: string;
  accountAlias?: string | null;
  channel?: string | null;
  kind: "INCOME" | "EXPENSE";
  actualDate: string | null;
  actualAmount: string | null;
};

export function accountKeys(entries: ReviewEntry[]) {
  const accounts = new Map<string, string>();
  for (const entry of entries) {
    const alias = entry.accountAlias?.trim();
    if (
      alias &&
      entry.channel !== "CARD" &&
      entry.actualDate &&
      entry.actualAmount !== null
    )
      accounts.set(alias.toLocaleLowerCase("pt-BR"), alias);
  }
  return [...accounts].map(([id, label]) => ({ id, label }));
}

export function parseReviewedBalance(value: string) {
  const match =
    /^(-)?(?:R\$\s*)?(\d{1,12}|[1-9]\d{0,2}(?:\.\d{3}){1,3})(?:,(\d{1,2}))?$/.exec(
      value.trim(),
    );
  if (!match) return null;
  const integer = match[2].replaceAll(".", "");
  return (
    BigInt(integer) * 100n * (match[1] ? -1n : 1n) +
    BigInt((match[3] ?? "").padEnd(2, "0")) * (match[1] ? -1n : 1n)
  );
}

export function reconcileAccountMonth(input: {
  month: string;
  entries: ReviewEntry[];
  accountId: string;
  start: string;
  end: string;
  openingBalance: string;
  closingBalance: string;
}) {
  const { month, entries, accountId, start, end } = input;
  const opening = parseReviewedBalance(input.openingBalance);
  const reported = parseReviewedBalance(input.closingBalance);
  if (
    !validFinanceReviewMonth(month) ||
    !accountKeys(entries).some(({ id }) => id === accountId) ||
    !validReviewDay(start, month) ||
    !validReviewDay(end, month) ||
    start > end ||
    opening === null ||
    reported === null
  )
    return null;

  const rows = entries.flatMap((entry) => {
    if (
      entry.channel === "CARD" ||
      entry.accountAlias?.trim().toLocaleLowerCase("pt-BR") !== accountId ||
      !entry.actualDate ||
      entry.actualDate < start ||
      entry.actualDate > end
    )
      return [];
    const cents = decimalToCents(entry.actualAmount);
    if (cents === null) return [];
    return [{ entry, signedCents: entry.kind === "INCOME" ? cents : -cents }];
  });
  const expected = rows.reduce(
    (balance, row) => balance + row.signedCents,
    opening,
  );
  return { expected, reported, difference: reported - expected, rows };
}

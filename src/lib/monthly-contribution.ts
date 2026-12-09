import { validFinanceReviewMonth } from "@/lib/finance-month-review";

export type MonthlyContribution = {
  month: string;
  amountCents: string;
  source: "client_reported";
  confirmedAt: string;
};

export function contributionMonthNow(date = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).format(date);
}

export function isContributionMonthEditable(month: string, date?: Date) {
  return validFinanceReviewMonth(month) && month <= contributionMonthNow(date);
}

export function contributionMonthLabel(month: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "UTC",
    year: "numeric",
    month: "long",
  }).format(new Date(month + "-01T00:00:00.000Z"));
}

export function isContributionAmount(value: string) {
  return /^(0|[1-9]\d{0,11})$/.test(value);
}

export function plannerContributionComparison(
  month: string,
  current: MonthlyContribution | null,
  baseline: {
    referenceDate: string;
    contributionAtReview?: MonthlyContribution | null;
  } | null,
) {
  if (!baseline) return null;
  const previousMonth = baseline.referenceDate.slice(0, 7);
  if (!validFinanceReviewMonth(previousMonth) || previousMonth >= month)
    return null;

  const saved = baseline.contributionAtReview;
  const previous = saved?.month === previousMonth ? saved : null;
  return {
    month: previousMonth,
    previous,
    wasCaptured: saved !== undefined,
    changeCents:
      current?.month === month && previous
        ? (
            BigInt(current.amountCents) - BigInt(previous.amountCents)
          ).toString()
        : null,
  };
}

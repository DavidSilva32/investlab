import { lastDayOfReviewMonth } from "@/lib/finance-month-review";
import { isEndedReviewMonth } from "@/lib/monthly-review-proof";

// Shadow contract only. No actual source currently guarantees this scope or
// classifies every realized expense. Never fill these inputs with user flags.
export type PaidEssentialMonthEvidence = {
  month: string;
  scope: "account-only" | "complete-observed-scope";
  pending: boolean;
  items: readonly (
    | {
        ledgerKey: string;
        kind: "essential" | "nonessential" | "unclassified";
        classification: "explicit" | "recurrence-only";
        paidOn: string | null;
        netPaidCents: string | null;
      }
    | {
        ledgerKey: string;
        kind: "excluded";
        evidence:
          | "confirmed-transfer"
          | "linked-card-settlement"
          | "resolved-reversal"
          | null;
      }
  )[];
};

export function checkPaidEssentialMonth(
  input: PaidEssentialMonthEvidence,
  today: string,
) {
  if (!isEndedReviewMonth(input.month, today))
    return { ready: false, reason: "open-month" } as const;
  if (input.scope !== "complete-observed-scope")
    return { ready: false, reason: "partial-coverage" } as const;
  if (input.pending)
    return { ready: false, reason: "pending-movement" } as const;
  const first = input.month + "-01";
  const last = lastDayOfReviewMonth(input.month);
  const keys = new Set<string>();
  let amount = 0n;
  for (const item of input.items) {
    if (!item.ledgerKey || keys.has(item.ledgerKey))
      return { ready: false, reason: "duplicate-movement" } as const;
    keys.add(item.ledgerKey);
    if (item.kind === "excluded") {
      if (!item.evidence)
        return { ready: false, reason: "unproven-exclusion" } as const;
      continue;
    }
    if (item.kind === "unclassified" || item.classification !== "explicit") {
      return { ready: false, reason: "unclassified-expense" } as const;
    }
    if (
      !item.paidOn ||
      !/^\d{4}-\d{2}-\d{2}$/.test(item.paidOn) ||
      item.paidOn < first ||
      item.paidOn > last ||
      !item.netPaidCents ||
      !/^\d{1,16}$/.test(item.netPaidCents)
    ) {
      return { ready: false, reason: "unproven-payment" } as const;
    }
    if (item.kind === "essential") amount += BigInt(item.netPaidCents);
  }
  return amount > 0n
    ? ({ ready: true, month: input.month, amountCents: amount } as const)
    : ({ ready: false, reason: "missing-paid-essentials" } as const);
}

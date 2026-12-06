import { describe, expect, it } from "vitest";
import {
  checkPaidEssentialMonth,
  type PaidEssentialMonthEvidence,
} from "@/lib/paid-essential-expense-evidence";

const today = "2026-12-06";
const paid = {
  ledgerKey: "rent",
  kind: "essential" as const,
  classification: "explicit" as const,
  paidOn: "2026-11-05",
  netPaidCents: "90000",
};
const base = {
  month: "2026-11",
  scope: "complete-observed-scope",
  pending: false,
  items: [paid],
} satisfies PaidEssentialMonthEvidence;
describe("shadow paid essential expense evidence contract", () => {
  it("includes explicit paid essentials, also nonrecurring, without counting other flows twice", () => {
    expect(
      checkPaidEssentialMonth(
        {
          ...base,
          items: [
            paid,
            { ...paid, ledgerKey: "food", netPaidCents: "11025" },
            {
              ...paid,
              ledgerKey: "entertainment",
              kind: "nonessential",
              netPaidCents: "999999",
            },
            {
              ledgerKey: "transfer",
              kind: "excluded",
              evidence: "confirmed-transfer",
            },
            {
              ledgerKey: "card-bill",
              kind: "excluded",
              evidence: "linked-card-settlement",
            },
            {
              ledgerKey: "matched-refund",
              kind: "excluded",
              evidence: "resolved-reversal",
            },
          ],
        },
        today,
      ),
    ).toEqual({ ready: true, month: "2026-11", amountCents: 101025n });
  });
  it.each<[Partial<PaidEssentialMonthEvidence>, string]>([
    [{ month: "2026-12" }, "open-month"],
    [{ scope: "account-only" }, "partial-coverage"],
    [{ pending: true }, "pending-movement"],
    [{ items: [paid, paid] }, "duplicate-movement"],
    [{ items: [{ ...paid, ledgerKey: "" }] }, "duplicate-movement"],
    [
      { items: [{ ledgerKey: "unknown", kind: "excluded", evidence: null }] },
      "unproven-exclusion",
    ],
    [{ items: [{ ...paid, kind: "unclassified" }] }, "unclassified-expense"],
    [
      { items: [{ ...paid, classification: "recurrence-only" }] },
      "unclassified-expense",
    ],
    [{ items: [{ ...paid, paidOn: null }] }, "unproven-payment"],
    [{ items: [{ ...paid, paidOn: "2026-11-xx" }] }, "unproven-payment"],
    [{ items: [{ ...paid, paidOn: "2026-10-31" }] }, "unproven-payment"],
    [{ items: [{ ...paid, paidOn: "2026-12-01" }] }, "unproven-payment"],
    [{ items: [{ ...paid, netPaidCents: null }] }, "unproven-payment"],
    [{ items: [{ ...paid, netPaidCents: "100,00" }] }, "unproven-payment"],
    [{ items: [] }, "missing-paid-essentials"],
    [{ items: [{ ...paid, netPaidCents: "0" }] }, "missing-paid-essentials"],
  ])("does not pass incomplete evidence (%j)", (changes, reason) => {
    expect(checkPaidEssentialMonth({ ...base, ...changes }, today)).toEqual({
      ready: false,
      reason,
    });
  });
});

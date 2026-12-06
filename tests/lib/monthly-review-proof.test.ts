import { describe, expect, it } from "vitest";
import {
  isEndedReviewMonth,
  verifyMonthReviewProof,
} from "@/lib/monthly-review-proof";

const base = {
  month: "2026-11",
  period: { start: "2026-11-01", end: "2026-11-30" },
  rows: [
    {
      sourceRow: 4,
      kind: "EXPENSE" as const,
      actualDate: "2026-11-15",
      amount: 35,
      errors: [],
    },
  ],
  links: [{ sourceRow: 4, entryId: "one" }],
  ledger: [
    {
      id: "one",
      kind: "EXPENSE",
      actualDate: "2026-11-15",
      actualAmount: "35.00",
      reviewStatus: "NONE",
    },
  ],
  openingBalance: "100,00",
  closingBalance: "65,00",
};

describe("source-scoped month review evidence", () => {
  it("only admits a closed calendar month in São Paulo", () => {
    expect(isEndedReviewMonth("2026-11", "2026-12-01")).toBe(true);
    expect(isEndedReviewMonth("2026-12", "2026-12-01")).toBe(false);
    expect(isEndedReviewMonth("2026-13", "2026-12-01")).toBe(false);
  });
  it("reconciles signed cents only when every imported row maps to a different ledger line", () => {
    expect(verifyMonthReviewProof(base)).toEqual({ status: "ready" });
    expect(
      verifyMonthReviewProof({
        ...base,
        rows: [{ ...base.rows[0], kind: "INCOME" as const }],
        ledger: [{ ...base.ledger[0], kind: "INCOME" }],
        closingBalance: "135,00",
      }).status,
    ).toBe("ready");
  });
  it.each([
    { period: null },
    { period: { start: "2026-11-02", end: "2026-11-30" } },
    { period: { start: "2026-11-01", end: "2026-11-28" } },
    { rows: [] },
    { rows: [{ ...base.rows[0], errors: ["linha inválida"] }] },
    { rows: [{ ...base.rows[0], actualDate: "2026-10-30" }] },
    { rows: [{ ...base.rows[0], actualDate: "2026-12-01" }] },
    { rows: [{ ...base.rows[0], actualDate: null }] },
    { rows: [{ ...base.rows[0], kind: null }] },
    { rows: [{ ...base.rows[0], amount: null }] },
    { links: [] },
    { links: [{ ...base.links[0], entryId: "foreign" }] },
    { links: [{ ...base.links[0], entryId: null }] },
    { links: [...base.links, { sourceRow: 5, entryId: "other" }] },
    {
      rows: [base.rows[0], { ...base.rows[0], sourceRow: 5 }],
      links: [...base.links, { sourceRow: 5, entryId: "one" }],
    },
    { ledger: [{ ...base.ledger[0], actualAmount: "36" }] },
    { ledger: [{ ...base.ledger[0], actualDate: "2026-11-16" }] },
    { ledger: [{ ...base.ledger[0], kind: "INCOME" }] },
    { ledger: [{ ...base.ledger[0], reviewStatus: "REVERSAL_PENDING" }] },
    { ledger: [...base.ledger, { ...base.ledger[0], id: "extra" }] },
    { openingBalance: "inventado" },
    { closingBalance: "NaN" },
    { closingBalance: "63,00" },
  ])("fails closed for source/ledger mismatches: %j", (changes) => {
    expect(verifyMonthReviewProof({ ...base, ...changes }).status).toBe(
      "blocked",
    );
  });
});

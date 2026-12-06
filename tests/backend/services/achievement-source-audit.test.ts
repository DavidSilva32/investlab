import { describe, expect, it } from "vitest";
import {
  calculateMonthlyPortfolioReview,
  type MonthlyPortfolioSnapshot,
} from "@/backend/services/monthly-portfolio-review";
import { evaluateWealthMilestones } from "@/lib/wealth-milestone-evidence";

const owner = "synthetic-owner";
const valuation = (
  id: string,
  referenceDate: string,
  totalValue: string,
): MonthlyPortfolioSnapshot => ({
  id,
  referenceDate,
  createdAt: referenceDate + "T15:00:00Z",
  importedAt: referenceDate + "T16:00:00Z",
  source: "B3",
  positions: [
    {
      identity: "fictitious-b3-position",
      totalValue,
      valuationSource: "FECHAMENTO",
    },
  ],
});

describe("achievement source audit: B3 records a document scope, not the whole portfolio", () => {
  it("is ready to compare two real-shaped B3 closes but cannot prove the universe", () => {
    const old = valuation("synthetic-oct", "2026-10-31", "9000.00");
    const recent = valuation("synthetic-nov", "2026-11-30", "110000.00");
    const comparison = calculateMonthlyPortfolioReview(
      [old, recent],
      "2026-11",
    );
    expect(comparison).toMatchObject({
      status: "ready",
      compositionCoverage: "equivalent",
      current: {
        sources: ["B3"],
        knownValueCents: "11000000",
        unvaluedPositionCount: 0,
      },
    });
    // Whether the owner has other positions is absent from BOTH source payloads.
    // Reconciliation does not create that proof from a complete-looking document.
    expect(
      evaluateWealthMilestones({
        owner,
        evaluatedOn: "2026-12-06",
        previous: { kind: "first-verification" },
        earned: [],
        current: {
          owner,
          observationId: recent.id,
          coverage: "unknown",
          scopeVersion: "b3-document-only",
          referenceDate: recent.referenceDate!,
          expectedPositions: 1,
          displayedValueCents: BigInt(comparison.current!.knownValueCents!),
          positions: [
            {
              id: recent.positions[0]!.identity!,
              valueCents: 11_000_000n,
              valuation: "B3_IMPORTED",
              valuationDate: recent.referenceDate,
            },
          ],
        },
      }),
    ).toEqual({ status: "blocked", reason: "current-evidence" });
  });
});

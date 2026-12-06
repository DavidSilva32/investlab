// @vitest-environment jsdom
import { expect, it } from "vitest";
import { getImportedReviewStatement } from "@/app/(private)/financas/_components/financial-review-reuse";

const complete = { start: "2026-11-01", end: "2026-11-30" };
const receipt = {
  importedCount: 1,
  alreadyImportedCount: 0,
  duplicateCount: 0,
  pendingReviewCount: 0,
  entriesByMonth: { "2026-11": ["fictional-entry"] },
};
const file = new File(["fixture"], "sample.CSV");
const defaults = { account: "Banco fictício", file, period: complete, receipt };

it.each([
  { account: " " },
  { file: null },
  { file: new File(["fixture"], "sample.txt") },
  { period: undefined },
])(
  "does not retain an incomplete or invalid attachment context",
  (overrides) => {
    expect(
      getImportedReviewStatement({ ...defaults, ...overrides }),
    ).toBeUndefined();
  },
);

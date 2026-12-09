import { expect, it } from "vitest";
import {
  contributionMonthNow,
  contributionMonthLabel,
  isContributionAmount,
  isContributionMonthEditable,
} from "@/lib/monthly-contribution";

it("uses the São Paulo month boundary rather than midnight UTC", () => {
  const prior = new Date("2026-12-01T02:59:59Z");
  expect(contributionMonthNow(prior)).toBe("2026-11");
  expect(contributionMonthNow(new Date("2026-12-01T03:00:00Z"))).toBe(
    "2026-12",
  );
  expect(isContributionMonthEditable("2026-12", prior)).toBe(false);
  expect(isContributionMonthEditable("2026-11", prior)).toBe(true);
  expect(isContributionMonthEditable("2026-01", prior)).toBe(true);
  expect(isContributionMonthEditable("2026-99", prior)).toBe(false);
  expect(contributionMonthLabel("2026-12")).toBe("dezembro de 2026");
  expect(isContributionAmount("999999999999")).toBe(true);
  expect(isContributionAmount("1000000000000")).toBe(false);
});

import { plannerContributionComparison } from "@/lib/monthly-contribution";

it("compares the currently declared total with only the matching month saved in the review", () => {
  const current = {
    month: "2026-12",
    amountCents: "1000000",
    source: "client_reported" as const,
    confirmedAt: "2026-12-08T16:00:00Z",
  };
  const prior = { ...current, month: "2026-10", amountCents: "0" };
  const baseline = { referenceDate: "2026-10-30", contributionAtReview: prior };
  expect(
    plannerContributionComparison(current.month, current, baseline),
  ).toEqual({
    month: "2026-10",
    previous: prior,
    wasCaptured: true,
    changeCents: "1000000",
  });
  expect(
    plannerContributionComparison(current.month, null, baseline)?.changeCents,
  ).toBeNull();
  expect(
    plannerContributionComparison(current.month, prior, baseline)?.changeCents,
  ).toBeNull();
  expect(
    plannerContributionComparison(current.month, current, {
      referenceDate: baseline.referenceDate,
    }),
  ).toMatchObject({ previous: null, wasCaptured: false, changeCents: null });
  expect(
    plannerContributionComparison(current.month, current, {
      ...baseline,
      contributionAtReview: null,
    }),
  ).toMatchObject({ previous: null, wasCaptured: true, changeCents: null });
  expect(
    plannerContributionComparison(current.month, current, {
      ...baseline,
      contributionAtReview: current,
    })?.previous,
  ).toBeNull();
  expect(
    plannerContributionComparison(current.month, current, null),
  ).toBeNull();
  expect(
    plannerContributionComparison(current.month, current, {
      ...baseline,
      referenceDate: "2026-12-01",
    }),
  ).toBeNull();
  expect(
    plannerContributionComparison(current.month, current, {
      ...baseline,
      referenceDate: "2026-13-01",
    }),
  ).toBeNull();
});

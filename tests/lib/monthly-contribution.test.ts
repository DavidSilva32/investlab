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

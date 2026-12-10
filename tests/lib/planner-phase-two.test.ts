import { describe, expect, it } from "vitest";
import {
  compareContributionTarget,
  plannerReference,
} from "@/lib/planner-phase-two";

describe("plannerReference", () => {
  const now = new Date("2026-12-10T02:45:00Z");
  const point = (referenceDate: string, source = "B3") => ({
    source,
    referenceDate,
  });

  it("does not confuse absent, impossible and future references with stale data", () => {
    expect(plannerReference([], now)).toBeNull();
    expect(
      plannerReference(
        [point("2026-02-30"), point("inválido"), point("2026-12-10")],
        now,
      ),
    ).toBeNull();
  });

  it("selects the newest evidence, using the São Paulo calendar and a 35-day threshold", () => {
    expect(
      plannerReference(
        [
          point("2026-11-01"),
          point("2026-11-04", "Valor informado"),
          point("2026-11-02"),
        ],
        now,
      ),
    ).toEqual({
      source: "Valor informado",
      referenceDate: "2026-11-04",
      stale: false,
    });
    expect(plannerReference([point("2026-11-03")], now)?.stale).toBe(true);
  });
});

describe("compareContributionTarget", () => {
  it("does not compare missing or unmatched months with an explicit zero", () => {
    const month = "2026-12";
    const earlier = { month: "2026-11", amountCents: "100" };
    const zero = { month, amountCents: "0" };
    const target = { month, amountCents: "800000" };
    expect(
      compareContributionTarget(month, earlier, zero).remainingCents,
    ).toBeNull();
    expect(
      compareContributionTarget(month, target, earlier).remainingCents,
    ).toBeNull();
    expect(compareContributionTarget(month, null, null).targetCents).toBeNull();
    expect(compareContributionTarget(month, target, zero).remainingCents).toBe(
      "800000",
    );
    expect(compareContributionTarget(month, zero, zero).remainingCents).toBe(
      "0",
    );
    expect(compareContributionTarget(month, zero, target).remainingCents).toBe(
      "-800000",
    );
  });
});

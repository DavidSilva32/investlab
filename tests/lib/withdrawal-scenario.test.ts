import { describe, expect, it } from "vitest";
import {
  parseScenarioAmount,
  simulateWithdrawalScenario,
} from "@/lib/withdrawal-scenario";

const fixture = {
  monthlyCost: "3.000,00",
  annualRate: "4",
  monthlyIncome: "",
  temporaryBalance: "",
};

describe("withdrawal scenario", () => {
  it("parses only nonnegative currency inputs in Brazilian notation", () => {
    expect(parseScenarioAmount(" R$ 1.234,56 ")).toBe(123456n);
    expect(parseScenarioAmount("0")).toBe(0n);
    for (const invalid of ["", "-2", "1.23", "1,234", "NaN", "1e3", "1,"]) {
      expect(parseScenarioAmount(invalid)).toBeNull();
    }
  });

  it.each([
    ["3", 120_000_000n],
    ["3,5", 102_857_143n],
    ["4", 90_000_000n],
  ])("uses the explicit %s percent rate", (annualRate, targetCents) => {
    expect(
      simulateWithdrawalScenario({ ...fixture, annualRate }),
    ).toMatchObject({
      kind: "result",
      targetCents,
      expenseCents: 300_000n,
      coverage: { kind: "missing" },
    });
  });

  it("refuses an absent, zero or malformed spending amount or rate", () => {
    for (const monthlyCost of ["", "0", "bad"]) {
      expect(simulateWithdrawalScenario({ ...fixture, monthlyCost })).toEqual({
        kind: "missing-cost",
      });
    }
    for (const annualRate of ["", "0", "101", "no"]) {
      expect(simulateWithdrawalScenario({ ...fixture, annualRate })).toEqual({
        kind: "missing-rate",
      });
    }
  });

  it("rounds the capital up to a cent and counts complete months only", () => {
    expect(
      simulateWithdrawalScenario({
        ...fixture,
        monthlyCost: "0,01",
        annualRate: "3,5",
      }),
    ).toMatchObject({
      targetCents: 343n,
    });
    expect(
      simulateWithdrawalScenario({
        ...fixture,
        monthlyIncome: "1.500",
        temporaryBalance: "9.800",
      }),
    ).toMatchObject({
      targetCents: 90_000_000n,
      coverage: { kind: "finite", months: 6n },
    });
    expect(
      simulateWithdrawalScenario({
        ...fixture,
        monthlyIncome: "0",
        temporaryBalance: "0",
      }),
    ).toMatchObject({
      coverage: { kind: "finite", months: 0n },
    });
  });

  it("keeps ongoing income, estimated capital and missing balance separate", () => {
    expect(
      simulateWithdrawalScenario({
        ...fixture,
        monthlyIncome: "3.000",
        temporaryBalance: "50",
      }),
    ).toMatchObject({
      coverage: { kind: "income-covers" },
      targetCents: 90_000_000n,
    });
    expect(
      simulateWithdrawalScenario({
        ...fixture,
        monthlyIncome: "3.000",
        temporaryBalance: "",
      }),
    ).toMatchObject({
      coverage: { kind: "missing" },
    });
  });
});

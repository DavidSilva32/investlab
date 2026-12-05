import { decimalToCents } from "@/lib/portfolio-money";
import { parseStrategyPercentage } from "@/lib/strategy-allocation-input";

const brazilianMoney = /^(?:\d{1,12}|\d{1,3}(?:\.\d{3}){1,3})(?:,\d{1,2})?$/;

export function parseScenarioAmount(value: string) {
  const normalized = value.trim().replace(/^R\$\s*/, "");
  if (!brazilianMoney.test(normalized)) return null;
  return decimalToCents(normalized.replaceAll(".", "").replace(",", "."));
}

type Coverage =
  | { kind: "missing" }
  | { kind: "income-covers" }
  | { kind: "finite"; months: bigint };

export type WithdrawalScenario =
  | { kind: "missing-cost" }
  | { kind: "missing-rate" }
  | {
      kind: "result";
      expenseCents: bigint;
      rateBps: number;
      targetCents: bigint;
      coverage: Coverage;
    };

export function simulateWithdrawalScenario(input: {
  monthlyCost: string;
  annualRate: string;
  monthlyIncome: string;
  temporaryBalance: string;
}): WithdrawalScenario {
  const expenseCents = parseScenarioAmount(input.monthlyCost);
  if (expenseCents === null || expenseCents === 0n) {
    return { kind: "missing-cost" };
  }
  const rateBps = parseStrategyPercentage(input.annualRate);
  if (rateBps === null || rateBps === 0) {
    return { kind: "missing-rate" };
  }
  const denominator = BigInt(rateBps);
  const targetCents =
    (expenseCents * 120_000n + denominator - 1n) / denominator;
  const monthlyIncome = parseScenarioAmount(input.monthlyIncome);
  const temporaryBalance = parseScenarioAmount(input.temporaryBalance);

  let coverage: Coverage = { kind: "missing" };
  if (monthlyIncome !== null && temporaryBalance !== null) {
    coverage =
      monthlyIncome >= expenseCents
        ? { kind: "income-covers" }
        : {
            kind: "finite",
            months: temporaryBalance / (expenseCents - monthlyIncome),
          };
  }
  return { kind: "result", expenseCents, rateBps, targetCents, coverage };
}

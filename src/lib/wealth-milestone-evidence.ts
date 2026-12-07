import type { PortfolioMoneySource } from "@/lib/portfolio-money";
import {
  monthAfter,
  validFinanceReviewMonth,
} from "@/lib/finance-month-review";

export const wealthMilestoneTargets = [
  { code: "wealth-10000", cents: 1_000_000n },
  { code: "wealth-50000", cents: 5_000_000n },
  { code: "wealth-100000", cents: 10_000_000n },
] as const;
export type WealthCode = (typeof wealthMilestoneTargets)[number]["code"];

export type WealthObservation = {
  owner: string;
  observationId: string;
  scopeVersion: string;
  coverage: "verified-complete" | "verified-recorded" | "partial" | "unknown";
  referenceDate: string;
  displayedValueCents: bigint | null;
  expectedPositions: number;
  positions: readonly {
    id: string;
    valueCents: bigint | null;
    valuation: PortfolioMoneySource;
    valuationDate: string | null;
    conversionDate?: string | null;
  }[];
};

type PreviousEvidence =
  // A trusted caller must know no earlier verified observation exists.
  | { kind: "first-verification" }
  | { kind: "prior"; observation: WealthObservation }
  | { kind: "unknown" };

type WealthMilestoneDecision =
  | {
      status: "blocked";
      reason: "current-evidence" | "previous-evidence" | "incomparable";
    }
  | {
      status: "eligible";
      codes: WealthCode[];
      celebration: WealthCode | null;
      recognition: "first-verified" | "crossing";
    };

function referenceMonth(date: string) {
  const month = date.slice(0, 7);
  if (!validFinanceReviewMonth(month) || !/^\d{4}-\d{2}-\d{2}$/.test(date))
    return null;
  const stamp = new Date(date + "T00:00:00Z");
  return Number.isFinite(stamp.getTime()) &&
    stamp.toISOString().slice(0, 10) === date
    ? month
    : null;
}

function verifiedTotal(
  owner: string,
  observation: WealthObservation,
  coverage: "verified-complete" | "verified-recorded" = "verified-complete",
) {
  const month = referenceMonth(observation.referenceDate);
  if (
    !owner ||
    observation.owner !== owner ||
    observation.coverage !== coverage ||
    !observation.observationId.trim() ||
    !observation.scopeVersion.trim() ||
    !month ||
    observation.displayedValueCents === null ||
    observation.expectedPositions !== observation.positions.length
  )
    return null;
  const positions = new Set<string>();
  let total = 0n;
  for (const position of observation.positions) {
    if (
      !position.id.trim() ||
      positions.has(position.id) ||
      position.valueCents === null ||
      position.valueCents < 0n ||
      (coverage === "verified-complete"
        ? position.valuationDate !== observation.referenceDate
        : !position.valuationDate ||
          !referenceMonth(position.valuationDate) ||
          position.valuationDate > observation.referenceDate) ||
      (position.valuation !== "B3_IMPORTED" &&
        position.valuation !== "MANUAL_REPORTED" &&
        position.valuation !== "MANUAL_CONVERTED") ||
      (position.valuation === "MANUAL_CONVERTED" &&
        position.conversionDate !== position.valuationDate)
    )
      return null;
    positions.add(position.id);
    total += position.valueCents;
  }
  return total === observation.displayedValueCents ? { total, month } : null;
}

/** Pass only server-verified observations with explicit scope attestation. */
export function evaluateWealthMilestones(input: {
  owner: string;
  current: WealthObservation;
  evaluatedOn: string;
  previous: PreviousEvidence;
  earned: readonly WealthCode[];
}): WealthMilestoneDecision {
  const current = verifiedTotal(input.owner, input.current);
  if (
    !current ||
    !referenceMonth(input.evaluatedOn) ||
    input.current.referenceDate > input.evaluatedOn
  )
    return { status: "blocked", reason: "current-evidence" };
  if (input.previous.kind === "unknown")
    return { status: "blocked", reason: "previous-evidence" };
  let earlier: bigint | null = null;
  if (input.previous.kind === "prior") {
    const prior = verifiedTotal(input.owner, input.previous.observation);
    if (!prior) return { status: "blocked", reason: "previous-evidence" };
    if (
      input.current.observationId ===
        input.previous.observation.observationId ||
      input.current.scopeVersion !== input.previous.observation.scopeVersion ||
      monthAfter(prior.month) !== current.month
    )
      return { status: "blocked", reason: "incomparable" };
    earlier = prior.total;
  }
  const codes = wealthMilestoneTargets
    .filter(
      ({ code, cents }) =>
        !input.earned.includes(code) &&
        current.total >= cents &&
        (earlier === null || earlier < cents),
    )
    .map(({ code }) => code);
  return {
    status: "eligible",
    codes,
    celebration: codes.at(-1) ?? null,
    recognition: earlier === null ? "first-verified" : "crossing",
  };
}

/** Expose the same private, validated evidence used by the automatic awards. */
export function recordedWealthTotal(
  owner: string,
  observation: WealthObservation,
  evaluatedOn: string,
) {
  if (observation.referenceDate > evaluatedOn) return null;
  return verifiedTotal(owner, observation, "verified-recorded")?.total ?? null;
}

/** Recognize documented holdings inside InvestLab. Crossing requires a real
 * comparable preceding observation; otherwise record the threshold as reached
 * without claiming when it was crossed. This does not attest outside scope. */
export function evaluateRecordedWealthMilestones(input: {
  owner: string;
  current: WealthObservation;
  previous: WealthObservation | null;
  evaluatedOn: string;
  earned: readonly WealthCode[];
}) {
  const current = verifiedTotal(
    input.owner,
    input.current,
    "verified-recorded",
  );
  if (
    !current ||
    !referenceMonth(input.evaluatedOn) ||
    input.current.referenceDate > input.evaluatedOn
  )
    return [];
  const previous =
    input.previous &&
    verifiedTotal(input.owner, input.previous, "verified-recorded");
  const earlier =
    previous &&
    input.previous &&
    input.current.scopeVersion === input.previous.scopeVersion &&
    input.current.observationId !== input.previous.observationId &&
    input.current.positions.every(
      ({ valuationDate }) => valuationDate === input.current.referenceDate,
    ) &&
    input.previous.positions.every(
      ({ valuationDate }) => valuationDate === input.previous!.referenceDate,
    ) &&
    monthAfter(previous.month) === current.month
      ? previous.total
      : null;
  return wealthMilestoneTargets
    .filter(
      ({ code, cents }) =>
        !input.earned.includes(code) && current.total >= cents,
    )
    .map(({ code, cents }) => ({
      code,
      recognition:
        earlier !== null && earlier < cents
          ? ("crossing" as const)
          : ("first-verified" as const),
    }));
}

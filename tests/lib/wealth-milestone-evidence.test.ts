import { describe, expect, it } from "vitest";
import {
  evaluateWealthMilestones,
  evaluateRecordedWealthMilestones,
  recordedWealthTotal,
  type WealthObservation,
} from "@/lib/wealth-milestone-evidence";

const referenceDate = "2026-11-30";
const current: WealthObservation = {
  owner: "fictitious-owner",
  observationId: "scope-nov",
  scopeVersion: "verified-scope-v1",
  coverage: "verified-complete",
  referenceDate,
  displayedValueCents: 10_000_000n,
  expectedPositions: 1,
  positions: [
    {
      id: "synthetic-position",
      valueCents: 10_000_000n,
      valuation: "B3_IMPORTED",
      valuationDate: referenceDate,
    },
  ],
};
const olderDate = "2026-10-31";
const older: WealthObservation = {
  ...current,
  observationId: "scope-oct",
  referenceDate: olderDate,
  expectedPositions: 0,
  displayedValueCents: 0n,
  positions: [],
};
const assess = (
  overrides: Partial<Parameters<typeof evaluateWealthMilestones>[0]> = {},
) =>
  evaluateWealthMilestones({
    owner: current.owner,
    evaluatedOn: "2026-12-06",
    current,
    previous: { kind: "first-verification" },
    earned: [],
    ...overrides,
  });

describe("verified wealth shadow contract", () => {
  it("credits every milestone in a valid first observation and announces only the highest", () => {
    expect(assess()).toEqual({
      status: "eligible",
      recognition: "first-verified",
      codes: ["wealth-10000", "wealth-50000", "wealth-100000"],
      celebration: "wealth-100000",
    });
  });
  it("crosses from genuine verified zero and does not reissue earned levels", () => {
    expect(
      assess({
        previous: { kind: "prior", observation: older },
        earned: ["wealth-10000"],
      }),
    ).toEqual({
      status: "eligible",
      recognition: "crossing",
      codes: ["wealth-50000", "wealth-100000"],
      celebration: "wealth-100000",
    });
    expect(
      assess({ earned: ["wealth-10000", "wealth-50000", "wealth-100000"] }),
    ).toMatchObject({ codes: [], celebration: null });
  });
  it("does not celebrate a decline or a repeat at the same value", () => {
    const observedEarlier = {
      ...older,
      positions: [{ ...current.positions[0]!, valuationDate: olderDate }],
      expectedPositions: 1,
      displayedValueCents: 10_000_000n,
    };
    expect(
      assess({ previous: { kind: "prior", observation: observedEarlier } }),
    ).toMatchObject({ codes: [], celebration: null });
    expect(
      assess({
        current: {
          ...current,
          expectedPositions: 0,
          positions: [],
          displayedValueCents: 0n,
        },
        previous: { kind: "prior", observation: observedEarlier },
      }),
    ).toMatchObject({ codes: [], celebration: null });
  });
  it.each([
    { coverage: "partial" },
    { coverage: "unknown" },
    { owner: "other-owner" },
    { expectedPositions: 2 },
    { referenceDate: "2026-02-31" },
    { displayedValueCents: null },
    { displayedValueCents: 1n },
    { positions: [{ ...current.positions[0]!, valueCents: null }] },
    { positions: [{ ...current.positions[0]!, valuation: "CDB_ESTIMATE" }] },
    { positions: [{ ...current.positions[0]!, valuationDate: olderDate }] },
    {
      positions: [
        {
          ...current.positions[0]!,
          valuation: "MANUAL_CONVERTED",
          conversionDate: null,
        },
      ],
    },
    {
      positions: [
        {
          ...current.positions[0]!,
          valuation: "MANUAL_CONVERTED",
          conversionDate: olderDate,
        },
      ],
    },
    {
      expectedPositions: 2,
      positions: [current.positions[0]!, current.positions[0]!],
    },
  ] satisfies Partial<WealthObservation>[])(
    "blocks incomplete current proof (case %#)",
    (change) => {
      expect(assess({ current: { ...current, ...change } })).toEqual({
        status: "blocked",
        reason: "current-evidence",
      });
    },
  );
  it("accepts observed same-date currency conversion", () => {
    expect(
      assess({
        current: {
          ...current,
          positions: [
            {
              ...current.positions[0]!,
              valuation: "MANUAL_CONVERTED",
              conversionDate: referenceDate,
            },
          ],
        },
      }),
    ).toMatchObject({ celebration: "wealth-100000" });
  });
  it("rejects future proofs and an invalid evaluation date", () => {
    expect(assess({ evaluatedOn: "2026-11-29" })).toEqual({
      status: "blocked",
      reason: "current-evidence",
    });
    expect(assess({ evaluatedOn: "2026-13-01" })).toEqual({
      status: "blocked",
      reason: "current-evidence",
    });
  });
  it("does not assume first observation from missing history", () => {
    expect(assess({ previous: { kind: "unknown" } })).toEqual({
      status: "blocked",
      reason: "previous-evidence",
    });
    expect(
      assess({
        previous: {
          kind: "prior",
          observation: { ...older, displayedValueCents: null },
        },
      }),
    ).toEqual({ status: "blocked", reason: "previous-evidence" });
  });
  it.each([
    { observationId: current.observationId },
    { scopeVersion: "other-scope" },
    { referenceDate },
    { referenceDate: "2026-09-30" },
    { referenceDate: "2026-12-31" },
  ])("refuses duplicates, gaps and changes of scope (case %#)", (change) => {
    expect(
      assess({
        previous: { kind: "prior", observation: { ...older, ...change } },
      }),
    ).toEqual({ status: "blocked", reason: "incomparable" });
  });
});

describe("recorded InvestLab scope", () => {
  const scoped: WealthObservation = {
    ...current,
    coverage: "verified-recorded",
  };
  it("rejects unverified, invalid-date and future observations", () => {
    for (const [observation, evaluatedOn] of [
      [current, "2026-12-06"],
      [scoped, "not-a-date"],
      [scoped, "2026-11-29"],
    ] as const) {
      expect(
        evaluateRecordedWealthMilestones({
          owner: scoped.owner,
          current: observation,
          previous: null,
          evaluatedOn,
          earned: [],
        }),
      ).toEqual([]);
    }
  });

  it("distinguishes a proved crossing from known thresholds already reached", () => {
    const previous: WealthObservation = {
      ...older,
      coverage: "verified-recorded",
      expectedPositions: 1,
      displayedValueCents: 2_000_000n,
      positions: [
        {
          ...scoped.positions[0]!,
          valueCents: 2_000_000n,
          valuationDate: olderDate,
        },
      ],
    };
    expect(
      evaluateRecordedWealthMilestones({
        owner: scoped.owner,
        current: scoped,
        previous,
        evaluatedOn: "2026-12-06",
        earned: [],
      }),
    ).toEqual([
      { code: "wealth-10000", recognition: "first-verified" },
      { code: "wealth-50000", recognition: "crossing" },
      { code: "wealth-100000", recognition: "crossing" },
    ]);
    for (const uncomparable of [
      { ...previous, coverage: "unknown" as const },
      { ...previous, scopeVersion: "changed" },
      { ...previous, observationId: scoped.observationId },
    ]) {
      expect(
        evaluateRecordedWealthMilestones({
          owner: scoped.owner,
          current: scoped,
          previous: uncomparable,
          evaluatedOn: "2026-12-06",
          earned: ["wealth-10000", "wealth-50000"],
        }),
      ).toEqual([{ code: "wealth-100000", recognition: "first-verified" }]);
    }
  });
});

it("returns only supported recorded progress and never calls a mixed-date result a crossing", () => {
  const scope: WealthObservation = {
    ...current,
    coverage: "verified-recorded",
    positions: [{ ...current.positions[0]!, valuationDate: "2026-11-25" }],
  };
  expect(recordedWealthTotal(scope.owner, scope, "2026-11-29")).toBeNull();
  expect(recordedWealthTotal("not-owner", scope, "2026-12-06")).toBeNull();
  expect(recordedWealthTotal(scope.owner, scope, "2026-12-06")).toBe(
    10_000_000n,
  );
  expect(
    evaluateRecordedWealthMilestones({
      owner: scope.owner,
      current: scope,
      previous: { ...older, coverage: "verified-recorded" },
      evaluatedOn: "2026-12-06",
      earned: ["wealth-10000", "wealth-50000"],
    }),
  ).toEqual([{ code: "wealth-100000", recognition: "first-verified" }]);
});

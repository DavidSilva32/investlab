import { describe, expect, it } from "vitest";
import {
  buildAssembledWealthObservation,
  buildAttestableWealthObservation,
} from "@/backend/services/wealth-observation-proof";
import { evaluateWealthMilestones } from "@/lib/wealth-milestone-evidence";

type Input = Parameters<typeof buildAttestableWealthObservation>[0];
const date = "2026-11-30";
const fixture: Input = {
  owner: "fiction-owner",
  period: "2026-11",
  referenceDate: date,
  b3Known: true,
  manual: [],
  liveManual: [],
  links: [],
  total: "10000000",
  positionCount: 1,
  untrackedManualCount: 0,
  snapshot: {
    id: "fictitious",
    referenceDate: date,
    createdAt: date + "T12:00:00Z",
    importedAt: date + "T12:00:00Z",
    source: "B3",
    positions: [
      {
        identity: "position",
        totalValue: "100000.00",
        valuationSource: "FECHAMENTO",
      },
    ],
  },
};
const position = fixture.snapshot!.positions[0]!;
describe("source proof for wealth milestones", () => {
  it("recomputes cent values but only affords scope after explicit attestation", () => {
    const bundle = buildAttestableWealthObservation(fixture)!;
    expect(bundle.revision).toMatch(/^[0-9a-f]{64}$/);
    expect(buildAttestableWealthObservation(fixture)).toEqual(bundle);
    const params = {
      owner: fixture.owner,
      current: bundle.observation,
      evaluatedOn: "2026-12-05",
      previous: { kind: "first-verification" } as const,
      earned: [],
    };
    expect(evaluateWealthMilestones(params)).toEqual({
      status: "blocked",
      reason: "current-evidence",
    });
    expect(
      evaluateWealthMilestones({
        ...params,
        current: { ...params.current, coverage: "verified-complete" },
      }),
    ).toMatchObject({
      codes: ["wealth-10000", "wealth-50000", "wealth-100000"],
      celebration: "wealth-100000",
    });
  });
  it("distinguishes a same-total source revision without accepting estimates", () => {
    expect(
      buildAttestableWealthObservation({
        ...fixture,
        snapshot: { ...fixture.snapshot!, id: "different-file" },
      })?.revision,
    ).not.toEqual(buildAttestableWealthObservation(fixture)?.revision);
    for (const valuationSource of [
      "CURVA",
      "INFORMADO",
      "CDB_ESTIMATE",
      null,
    ]) {
      expect(
        buildAttestableWealthObservation({
          ...fixture,
          snapshot: {
            ...fixture.snapshot!,
            positions: [{ ...position, valuationSource }],
          },
        }),
      ).toBeNull();
    }
  });
  it.each([
    { snapshot: null },
    { snapshot: { ...fixture.snapshot!, referenceDate: "2026-11-25" } },
    { untrackedManualCount: 1 },
    { liveManual: [{ assetKey: "outside-observation" }] },
    { total: "10000001" },
    { positionCount: 2 },
    {
      snapshot: {
        ...fixture.snapshot!,
        positions: [{ ...position, totalValue: null }],
      },
    },
    {
      snapshot: {
        ...fixture.snapshot!,
        positions: [{ ...position, identity: null }],
      },
    },
  ])("fails closed on unsupported or missing evidence (case %#)", (partial) => {
    expect(
      buildAttestableWealthObservation({ ...fixture, ...partial }),
    ).toBeNull();
  });
  it("accepts a dated last trading day without assuming it is the last calendar day", () => {
    const referenceDate = "2026-11-27";
    const proof = buildAttestableWealthObservation({
      ...fixture,
      referenceDate,
      snapshot: { ...fixture.snapshot!, referenceDate },
    });
    expect(proof?.observation.referenceDate).toBe(referenceDate);
  });
  it("rejects dates outside the reviewed month, an ownerless request and a negative position", () => {
    expect(
      buildAttestableWealthObservation({ ...fixture, owner: "" }),
    ).toBeNull();
    expect(
      buildAttestableWealthObservation({
        ...fixture,
        referenceDate: "fictitious",
      }),
    ).toBeNull();
    expect(
      buildAttestableWealthObservation({
        ...fixture,
        referenceDate: "2026-12-01",
      }),
    ).toBeNull();
    expect(
      buildAttestableWealthObservation({
        ...fixture,
        snapshot: {
          ...fixture.snapshot!,
          positions: [{ ...position, totalValue: "-1" }],
        },
      }),
    ).toBeNull();
  });

  it("refuses orphan links and duplicate IDs while preserving already reconciled manual positions without duplication", () => {
    const manual = {
      assetKey: "manual-a",
      product: "Manual A",
      assetCode: null,
      currency: "BRL",
      convertedValueBrl: null,
      totalValue: "1.00",
      positionDate: date,
      conversionDate: null,
      status: "ACTIVE" as const,
      recordedAt: date + "T12:00:00Z",
    };
    const link = {
      id: "fictitious",
      manualAssetKey: manual.assetKey,
      importedAssetKey: "linked",
      status: "LINK" as const,
      effectiveFrom: date,
      recordedAt: date + "T12:00:00Z",
    };
    expect(
      buildAttestableWealthObservation({
        ...fixture,
        manual: [manual],
        links: [link],
      }),
    ).toBeNull();
    const snapshot = {
      ...fixture.snapshot!,
      positions: [{ ...position, reconciliationAssetKey: "linked" }],
    };
    const linked = buildAttestableWealthObservation({
      ...fixture,
      snapshot,
      manual: [manual],
      links: [link],
    });
    expect(linked?.observation.positions.map(({ id }) => id)).toEqual([
      "manual:manual-a",
    ]);
    expect(
      buildAttestableWealthObservation({
        ...fixture,
        snapshot: {
          ...snapshot,
          positions: [...snapshot.positions, ...snapshot.positions],
        },
        total: "20000000",
        positionCount: 2,
      }),
    ).toBeNull();
  });

  it("reviews manually reported BRL and sorts stable records without relying on response order", () => {
    const manual = (assetKey: string, totalValue: string | null) => ({
      assetKey,
      product: "Manual",
      assetCode: null,
      currency: "BRL",
      convertedValueBrl: null,
      totalValue,
      positionDate: date,
      conversionDate: null,
      status: "ACTIVE" as const,
      recordedAt: date + "T12:00:00Z",
    });
    const a = manual("a", "1.00"),
      b = manual("b", "2.00");
    const fields = {
      ...fixture,
      snapshot: null,
      b3Known: false,
      total: "300",
      positionCount: 2,
    };
    const current = buildAttestableWealthObservation({
      ...fields,
      manual: [b, a],
    });
    expect(
      current?.observation.positions.map(({ id, valuation }) => [
        id,
        valuation,
      ]),
    ).toEqual([
      ["manual:a", "MANUAL_REPORTED"],
      ["manual:b", "MANUAL_REPORTED"],
    ]);
    expect(
      buildAttestableWealthObservation({ ...fields, manual: [a, b] })?.revision,
    ).toBe(current?.revision);
    expect(
      buildAttestableWealthObservation({
        ...fields,
        manual: [a, manual("b", null)],
      }),
    ).toBeNull();
    expect(
      buildAttestableWealthObservation({
        ...fields,
        manual: [a, manual("b", "-2.00")],
      }),
    ).toBeNull();
    expect(
      buildAttestableWealthObservation({
        ...fields,
        manual: [a, manual("", "2.00")],
      }),
    ).toBeNull();
    expect(
      buildAttestableWealthObservation({
        ...fields,
        manual: [],
        positionCount: 0,
        total: "0",
      }),
    ).toBeNull();
    expect(
      buildAttestableWealthObservation({
        ...fields,
        manual: [a, { ...b, status: "DELETED" }],
      }),
    ).toBeNull();
  });

  it("needs same-day manual positions and actual dated conversion; unknown B3 cannot substitute", () => {
    const manual = {
      assetKey: "fictitious:manual",
      assetCode: "MANUAL",
      product: "Fictitious",
      currency: "USD",
      totalValue: "100",
      convertedValueBrl: "510.00",
      positionDate: date,
      conversionDate: date,
      recordedAt: date + "T12:00:00Z",
      status: "ACTIVE" as const,
    };
    const verified = {
      ...fixture,
      b3Known: false,
      snapshot: null,
      total: "51000",
      manual: [manual],
      liveManual: [manual],
    };
    expect(
      buildAttestableWealthObservation(verified)?.observation.positions[0]
        ?.valuation,
    ).toBe("MANUAL_CONVERTED");
    expect(
      buildAttestableWealthObservation({
        ...verified,
        manual: [{ ...manual, conversionDate: "2026-11-29" }],
      }),
    ).toBeNull();
    expect(
      buildAttestableWealthObservation({
        ...verified,
        manual: [{ ...manual, positionDate: "2026-11-29" }],
      }),
    ).toBeNull();
  });
});

describe("assembled holdings from source evidence", () => {
  const today = "2026-12-05";
  const position = {
    product: "Fundo fictício",
    assetCode: "FICT3",
    identity: "fict",
    reconciliationAssetKey: "bank:fict",
    totalValue: "60000",
    valuationSource: "FECHAMENTO",
  };
  const base: Parameters<typeof buildAssembledWealthObservation>[0] = {
    owner: "fict",
    today,
    events: [],
    snapshot: { ...fixture.snapshot!, positions: [position] },
    manual: [],
  };
  const manual = {
    assetKey: "manual-fict",
    product: "Exterior fictício",
    currency: "USD",
    positionDate: today,
    conversionDate: today,
    convertedValueBrl: "20000",
  };
  it("keeps foreign conversion and separate dates in the validated revision", () => {
    const bundle = buildAssembledWealthObservation({
      ...base,
      manual: [manual],
    })!;
    expect(bundle.observation.referenceDate).toEqual(today);
    expect(bundle.observation.displayedValueCents).toEqual(8_000_000n);
    expect(bundle.observation.positions).toMatchObject([
      { id: "b3:fict", valuationDate: date },
      { id: "manual:manual-fict", valuationDate: today, conversionDate: today },
    ]);
    expect(
      buildAssembledWealthObservation({
        ...base,
        manual: [{ ...manual, conversionDate: date }],
      }),
    ).toBeNull();
    expect(
      buildAssembledWealthObservation({
        ...base,
        snapshot: null,
        manual: [manual],
      })?.observation.displayedValueCents,
    ).toBe(2_000_000n);
  });
  it.each(["INFORMADO", "CURVA"] as const)(
    "recognizes only an explicit B3 reported value, not projected curve: %s",
    (method) => {
      const proof = buildAssembledWealthObservation({
        ...base,
        snapshot: {
          ...base.snapshot!,
          positions: [{ ...position, valuationSource: method }],
        },
      });
      expect(proof?.observation.displayedValueCents ?? null).toBe(
        method === "INFORMADO" ? 6_000_000n : null,
      );
    },
  );
  it("includes the as-of curve from the confirmed B3 file, not a contradictory later projection", () => {
    const snapshot = {
      ...base.snapshot!,
      positions: [
        {
          ...position,
          valuationSource: "CURVA",
          curveTotalValue: "60000.00",
        },
      ],
    };
    expect(
      buildAssembledWealthObservation({
        ...base,
        snapshot,
        manual: [manual],
      })?.observation.displayedValueCents,
    ).toBe(8_000_000n);
    expect(
      buildAssembledWealthObservation({
        ...base,
        snapshot: {
          ...snapshot,
          positions: [{ ...snapshot.positions[0], totalValue: "63000" }],
        },
        manual: [manual],
      }),
    ).toBeNull();
  });
  it("blocks broken/overlapping links and ambiguous manual source identity", () => {
    const link = {
      id: "link",
      importedAssetKey: "bank:fict",
      manualAssetKey: manual.assetKey,
      status: "LINK" as const,
      effectiveFrom: date,
      recordedAt: date,
    };
    for (const input of [
      { ...base, manual: [manual, manual] },
      {
        ...base,
        events: [link, { ...link, id: "overlap", manualAssetKey: "other" }],
      },
      { ...base, events: [{ ...link, importedAssetKey: "unknown" }] },
      { ...base, manual: [{ ...manual, product: undefined }] },
    ])
      expect(buildAssembledWealthObservation(input)).toBeNull();
  });
});

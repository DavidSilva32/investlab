import { describe, expect, it } from "vitest";
import {
  calculateMonthlyPortfolioReview,
  type CurrentManualPortfolioPosition,
  type ManualPortfolioObservation,
  type MonthlyPortfolioSnapshot,
} from "@/backend/services/monthly-portfolio-review";
import type { ReconciliationEvent } from "@/backend/services/position-reconciliation";

const referenceDate = "2026-11-30";
const snapshot: MonthlyPortfolioSnapshot = {
  id: "fictitious",
  referenceDate,
  createdAt: referenceDate + "T15:00:00Z",
  importedAt: referenceDate + "T16:00:00Z",
  source: "B3",
  positions: [
    {
      label: "B3-FICTÍCIO",
      identity: "a",
      reconciliationAssetKey: "act",
      totalValue: "0.00",
      valuationSource: "CURVA",
    },
    {
      label: "B3-SEM-VALOR",
      identity: "b",
      totalValue: null,
      valuationSource: "FECHAMENTO",
    },
    {
      label: "B3-SEM-MÉTODO",
      identity: "c",
      totalValue: "5.00",
      valuationSource: null,
    },
  ],
};
const manual = (
  overrides: Partial<ManualPortfolioObservation> = {},
): ManualPortfolioObservation => ({
  assetKey: "legacy:aaa",
  assetCode: "MANUAL-USD",
  product: "Fundo fictício",
  currency: "USD",
  positionDate: referenceDate,
  conversionDate: null,
  recordedAt: referenceDate + "T12:00:00Z",
  status: "ACTIVE",
  totalValue: "100",
  convertedValueBrl: "550",
  ...overrides,
});
const legacy: CurrentManualPortfolioPosition = {
  assetKey: "legacy:missing",
  assetCode: "MANUAL-SEM-HISTÓRICO",
};
describe("private position source review", () => {
  it("uses the same selected month without changing totals and keeps missing/unknown rows visible", () => {
    const observations = [
      manual(),
      manual({
        assetKey: "manual:no-value",
        assetCode: "MANUAL-SEM-BRL",
        convertedValueBrl: null,
      }),
    ];
    const bare = calculateMonthlyPortfolioReview(
      [snapshot],
      "2026-11",
      observations,
      [legacy],
      [],
    );
    const detail = calculateMonthlyPortfolioReview(
      [snapshot],
      "2026-11",
      observations,
      [legacy],
      [],
      true,
    );
    expect(bare).not.toHaveProperty("evidence");
    expect(detail.current).toEqual(bare.current);
    expect(detail.evidence).toEqual({
      b3: {
        referenceDate,
        positions: [
          {
            label: "B3-FICTÍCIO",
            referenceDate,
            status: "reported",
            method: "CURVA",
          },
          {
            label: "B3-SEM-VALOR",
            referenceDate,
            status: "no-value",
            method: "FECHAMENTO",
          },
          {
            label: "B3-SEM-MÉTODO",
            referenceDate,
            status: "method-unknown",
            method: undefined,
          },
        ],
      },
      manual: [
        {
          label: "MANUAL-USD",
          referenceDate,
          conversionDate: null,
          status: "date-missing",
        },
        {
          label: "MANUAL-SEM-BRL",
          referenceDate,
          conversionDate: null,
          status: "no-value",
        },
        {
          label: "MANUAL-SEM-HISTÓRICO",
          referenceDate: null,
          conversionDate: null,
          status: "history-missing",
        },
      ],
    });
    expect(
      calculateMonthlyPortfolioReview(
        [snapshot],
        "2026-10",
        observations,
        [],
        [],
        true,
      ),
    ).not.toHaveProperty("evidence");
  });

  it("keeps linked manual entries visible without implying that absent B3 entries were checked", () => {
    const link = (
      manualAssetKey: string,
      importedAssetKey: string,
    ): ReconciliationEvent => ({
      id: manualAssetKey,
      status: "LINK",
      manualAssetKey,
      importedAssetKey,
      effectiveFrom: "2026-11-01",
      recordedAt: "2026-11-01T12:00:00Z",
    });
    const detail = calculateMonthlyPortfolioReview(
      [snapshot],
      "2026-11",
      [
        manual({ assetKey: "m:link", assetCode: "VINCULADA" }),
        manual({ assetKey: "m:missing", assetCode: "VÍNCULO PENDENTE" }),
      ],
      [],
      [link("m:link", "act"), link("m:missing", "other")],
      true,
    );
    expect(detail.evidence?.manual.map((m) => [m.label, m.status])).toEqual([
      ["VINCULADA", "linked"],
      ["VÍNCULO PENDENTE", "linked-b3-missing"],
    ]);
  });
});

it("labels B3 without identification and keeps known manual-only sources without inventing values", () => {
  const capture = (proof: unknown) =>
    expect(proof).toMatchObject({
      observation: {
        coverage: "unknown",
        positions: [{ id: "b3:a", valueCents: 0n, valuation: "B3_IMPORTED" }],
      },
    });
  const b3Close = {
    ...snapshot,
    positions: [
      { ...snapshot.positions[0]!, label: " ", valuationSource: "MTM" },
    ],
  };
  const b3 = calculateMonthlyPortfolioReview(
    [b3Close],
    "2026-11",
    [],
    [],
    [],
    true,
    { owner: "owner-1", capture },
  );
  expect(b3.evidence?.b3.positions).toEqual([
    {
      label: "Posição B3 sem identificação",
      referenceDate,
      status: "reported",
      method: "MTM",
    },
  ]);
  const laterSnapshot = {
    ...snapshot,
    referenceDate: "2026-12-31",
    createdAt: "2026-12-31T15:00:00Z",
    importedAt: "2026-12-31T16:00:00Z",
  };
  const reais = manual({
    assetKey: "reais",
    assetCode: null,
    product: "   Título nacional",
    currency: "BRL",
    totalValue: "10.00",
  });
  const repaired = manual({
    assetKey: "conversao",
    assetCode: "USD-CONVERTIDO",
    conversionDate: referenceDate,
  });
  const previousScope = calculateMonthlyPortfolioReview(
    [laterSnapshot],
    "2026-11",
    [reais, repaired],
    [reais, repaired, { assetKey: "without-history" }],
    [],
    true,
    { owner: "owner-1", capture: (proof) => expect(proof).toBeNull() },
  );
  expect(previousScope.evidence).toEqual({
    b3: { referenceDate: null, positions: [] },
    manual: [
      {
        label: "Título nacional",
        referenceDate,
        conversionDate: null,
        status: "reported",
      },
      {
        label: "USD-CONVERTIDO",
        referenceDate,
        conversionDate: referenceDate,
        status: "reported",
      },
      {
        label: "Posição manual sem identificação",
        referenceDate: null,
        conversionDate: null,
        status: "history-missing",
      },
    ],
  });
});

it("distinguishes a displayed fallback manual record from actual observation history", () => {
  const currentlyKnown = {
    assetKey: "known",
    product: "Título histórico sem trilha",
    currency: "BRL",
    totalValue: "10.00",
    positionDate: referenceDate,
    updatedAt: referenceDate + "T15:00:00Z",
  };
  const data = calculateMonthlyPortfolioReview(
    [],
    "2026-11",
    [],
    [currentlyKnown],
    [],
    true,
  );
  expect(data.evidence?.manual).toEqual([
    {
      label: "Título histórico sem trilha",
      referenceDate,
      conversionDate: null,
      status: "history-missing",
    },
  ]);
});

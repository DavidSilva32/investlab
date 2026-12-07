import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  calculateMonthlyPortfolioReview,
  type ManualPortfolioObservation,
  type MonthlyPortfolioSnapshot,
} from "@/backend/services/monthly-portfolio-review";
import {
  importedReconciliationKey,
  type ReconciliationEvent,
} from "@/backend/services/position-reconciliation";
import type { AttestableWealthObservation } from "@/backend/services/wealth-observation-proof";
import {
  confirmWealthReview,
  getWealthReview,
  reconcileExistingWealthReviewForAchievements,
  readRecordedWealthProgress,
} from "@/backend/repositories/portfolio-wealth-confirmation.repository";
import {
  getDataOwnerId,
  runWithDataOwner,
} from "@/infrastructure/auth/data-owner-context";
import {
  accountAchievements,
  portfolioWealthConfirmations,
} from "@/infrastructure/database/schema";

const mocks = vi.hoisted(() => ({
  client: vi.fn(),
  transaction: vi.fn(),
  monthlyReview: vi.fn(),
}));
vi.mock("@/infrastructure/database/client", () => ({
  getDatabaseClient: mocks.client,
}));
vi.mock("@/backend/services/portfolio.service", () => ({
  portfolioService: { getMonthlyReview: mocks.monthlyReview },
}));
vi.mock("@/lib/valuation-date", () => ({
  todayInSaoPaulo: () => "2026-12-07",
}));

const asOwner = <T>(fn: () => T) => runWithDataOwner("owner-1", fn);
const currentMonth = "2026-11";
const previousMonth = "2026-10";
const revision = "current-rev";
const previousRevision = "preceding-rev";
type ReviewFixture = {
  proof?: AttestableWealthObservation;
  status?: "ready" | "no_previous_close" | "partial";
  latest?: string;
};
type ConfirmationRow = { period: string; observationRevision: string };
const dialect = new PgDialect();
const reviewByMonth = new Map<string, ReviewFixture>();
const markRows: ConfirmationRow[] = [];
const badges: { code: string }[] = [];

function observation(
  month: "2026-11" | "2026-10" = currentMonth,
  witnessed = revision,
  total = 12_500_000n,
): AttestableWealthObservation {
  const date = month === currentMonth ? "2026-11-30" : "2026-10-31";
  return {
    revision: witnessed,
    observation: {
      owner: "owner-1",
      observationId: witnessed,
      scopeVersion: "scope-1",
      coverage: "unknown",
      referenceDate: date,
      displayedValueCents: total,
      expectedPositions: 1,
      positions: [
        {
          id: "first-position",
          valueCents: total,
          valuation: "B3_IMPORTED",
          valuationDate: date,
        },
      ],
    },
  };
}

const filters: { table: unknown; sql: string; params: unknown[] }[] = [];
const read = vi.fn(() => ({
  from: (table: unknown) => ({
    where: (condition: SQL) => {
      const query = dialect.sqlToQuery(condition);
      filters.push({ table, sql: query.sql, params: query.params });
      if (table === accountAchievements) return Promise.resolve([...badges]);
      expect(table).toBe(portfolioWealthConfirmations);
      const limit = async (size: number) => markRows.slice(0, size);
      return { limit, orderBy: () => ({ limit }) };
    },
  }),
}));
const locks = vi.fn(async (query: SQL) => {
  const rendered = dialect.sqlToQuery(query);
  expect(rendered.sql).toContain("pg_advisory_xact_lock");
  expect(rendered.params).toEqual(["owner-1"]);
});
const saveConfirmation = vi.fn(async (_values: unknown) => undefined);
const saveBadges = vi.fn((values: { code: string }[]) => ({
  onConflictDoNothing: () => ({
    returning: async () => {
      const inserted = values.filter(({ code }) =>
        badges.every((badge) => badge.code !== code),
      );
      badges.push(...inserted);
      return inserted;
    },
  }),
}));
const insert = vi.fn((table: unknown) => {
  if (table === accountAchievements) return { values: saveBadges };
  expect(table).toBe(portfolioWealthConfirmations);
  return { values: saveConfirmation };
});
const tx = { execute: locks, select: read, insert };

beforeEach(() => {
  vi.clearAllMocks();
  reviewByMonth.clear();
  reviewByMonth.set(currentMonth, { proof: observation() });
  markRows.length = 0;
  badges.length = 0;
  filters.length = 0;
  mocks.client.mockReturnValue({
    select: read,
    transaction: mocks.transaction,
  });
  mocks.transaction.mockImplementation(async (fn) => fn(tx));
  mocks.monthlyReview.mockImplementation(
    async (
      month: string,
      _requestId: string,
      includeEvidence: boolean,
      binding: {
        owner: string;
        capture: (proof: AttestableWealthObservation) => void;
      },
    ) => {
      const fixture = reviewByMonth.get(month);
      expect(includeEvidence).toBe(true);
      expect(binding.owner).toBe(getDataOwnerId());
      if (fixture?.proof) binding.capture(fixture.proof);
      return {
        availablePeriods: [fixture?.latest ?? month],
        status: fixture?.status ?? "ready",
        selectedPeriod: month,
      };
    },
  );
});

describe("private wealth monthly review", () => {
  it.each([
    { month: "2026-12", fixture: { proof: observation() } },
    {
      month: currentMonth,
      fixture: { latest: "2026-12", proof: observation() },
    },
    {
      month: currentMonth,
      fixture: { status: "partial", proof: observation() },
    },
    { month: currentMonth, fixture: {} },
  ] satisfies { month: string; fixture: ReviewFixture }[])(
    "does not query confirmation rows without a current completed proof %#",
    async ({ month, fixture }) => {
      reviewByMonth.set(month, fixture);
      const result = await asOwner(() => getWealthReview(month));
      expect(result.qualification).toEqual({ status: "blocked" });
      expect(mocks.client).not.toHaveBeenCalled();
    },
  );

  it("matches only the authenticated owner's latest revision and hides proof details", async () => {
    reviewByMonth.set(currentMonth, {
      proof: observation(),
      status: "no_previous_close",
    });
    const result = await asOwner(() =>
      getWealthReview(currentMonth, "review-1"),
    );
    expect(result).toEqual({
      availablePeriods: [currentMonth],
      selectedPeriod: currentMonth,
      status: "no_previous_close",
      qualification: { status: "ready", revision },
    });
    expect(mocks.monthlyReview).toHaveBeenCalledExactlyOnceWith(
      currentMonth,
      "review-1",
      true,
      expect.objectContaining({ owner: "owner-1" }),
      undefined,
    );
    expect(filters[0]).toMatchObject({
      table: portfolioWealthConfirmations,
      params: ["owner-1", currentMonth],
    });
    markRows.push({ period: currentMonth, observationRevision: revision });
    await expect(
      asOwner(() => getWealthReview(currentMonth)),
    ).resolves.toMatchObject({
      qualification: { status: "confirmed", revision },
    });
    markRows[0]!.observationRevision = "obsolete";
    await expect(
      asOwner(() => getWealthReview(currentMonth)),
    ).resolves.toMatchObject({
      qualification: { status: "blocked" },
    });
  });
});

describe("private wealth confirmation writes", () => {
  it("records ownership and opaque proof only, queues all new levels, and ignores unrelated badges", async () => {
    badges.push({ code: "reserve-lighthouse" });
    await expect(
      asOwner(() => confirmWealthReview(currentMonth, revision, "write-1")),
    ).resolves.toEqual({
      status: "confirmed",
      earned: true,
    });
    expect(mocks.transaction).toHaveBeenCalledExactlyOnceWith(
      expect.any(Function),
      { isolationLevel: "repeatable read" },
    );
    expect(locks).toHaveBeenCalledTimes(1);
    expect(mocks.monthlyReview).toHaveBeenCalledExactlyOnceWith(
      currentMonth,
      "write-1",
      true,
      expect.objectContaining({ owner: "owner-1" }),
      tx,
    );
    expect(filters.map(({ params }) => params)).toEqual([
      ["owner-1"],
      ["owner-1"],
    ]);
    expect(saveConfirmation).toHaveBeenCalledExactlyOnceWith({
      userId: "owner-1",
      period: currentMonth,
      observationRevision: revision,
    });
    expect(saveBadges).toHaveBeenCalledExactlyOnceWith([
      {
        userId: "owner-1",
        code: "wealth-10000",
        recognition: "first-verified",
        deliveryKey: null,
      },
      {
        userId: "owner-1",
        code: "wealth-50000",
        recognition: "first-verified",
        deliveryKey: null,
      },
      {
        userId: "owner-1",
        code: "wealth-100000",
        recognition: "first-verified",
        deliveryKey: null,
      },
    ]);
  });

  it("will not write without the exact owner-scoped current revision", async () => {
    await expect(confirmWealthReview(currentMonth, revision)).rejects.toThrow(
      "A data owner is required",
    );
    expect(mocks.transaction).not.toHaveBeenCalled();
    await expect(
      asOwner(() => confirmWealthReview(currentMonth, "wrong")),
    ).resolves.toBeNull();
    reviewByMonth.clear();
    await expect(
      asOwner(() => confirmWealthReview(currentMonth, revision)),
    ).resolves.toBeNull();
    expect(read).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });

  it.each([
    {
      priorMonth: currentMonth,
      priorRevision: revision,
      result: { status: "confirmed", earned: false },
    },
    { priorMonth: currentMonth, priorRevision: "wrong", result: null },
    { priorMonth: "2026-12", priorRevision: revision, result: null },
  ])(
    "does not rewrite a month already at or before the recorded proof %#",
    async ({ priorMonth, priorRevision, result }) => {
      markRows.push({ period: priorMonth, observationRevision: priorRevision });
      await expect(
        asOwner(() => confirmWealthReview(currentMonth, revision)),
      ).resolves.toEqual(result);
      expect(insert).not.toHaveBeenCalled();
    },
  );

  it("only grants the new crossing after comparing a still-valid previous marker", async () => {
    markRows.push({
      period: previousMonth,
      observationRevision: previousRevision,
    });
    reviewByMonth.set(previousMonth, {
      proof: observation(previousMonth, previousRevision, 900_000n),
    });
    reviewByMonth.set(currentMonth, {
      proof: observation(currentMonth, revision, 5_100_000n),
    });
    badges.push({ code: "wealth-10000" });
    await expect(
      asOwner(() => confirmWealthReview(currentMonth, revision)),
    ).resolves.toEqual({ status: "confirmed", earned: true });
    expect(mocks.monthlyReview).toHaveBeenCalledTimes(2);
    expect(saveBadges).toHaveBeenCalledExactlyOnceWith([
      {
        userId: "owner-1",
        code: "wealth-50000",
        recognition: "crossing",
        deliveryKey: null,
      },
    ]);
  });

  it.each([undefined, observation(previousMonth, "changed")])(
    "keeps an uncomparable new month as just a baseline %#",
    async (proof) => {
      markRows.push({
        period: previousMonth,
        observationRevision: previousRevision,
      });
      reviewByMonth.set(previousMonth, { proof });
      await expect(
        asOwner(() => confirmWealthReview(currentMonth, revision)),
      ).resolves.toEqual({ status: "confirmed", earned: false });
      expect(saveConfirmation).toHaveBeenCalledTimes(1);
      expect(saveBadges).not.toHaveBeenCalled();
    },
  );

  it("stores a below-threshold first verification without a badge", async () => {
    reviewByMonth.set(currentMonth, {
      proof: observation(currentMonth, revision, 10_000n),
    });
    await expect(
      asOwner(() => confirmWealthReview(currentMonth, revision)),
    ).resolves.toEqual({ status: "confirmed", earned: false });
    expect(saveConfirmation).toHaveBeenCalledTimes(1);
    expect(saveBadges).not.toHaveBeenCalled();
  });

  it.each([
    { code: "40001" },
    { code: "23505", table: "portfolio_wealth_confirmations" },
    new Error("drizzle conflict", { cause: { code: "40001" } }),
  ])(
    "re-reads a concurrent commit once and does not enqueue a second badge %#",
    async (conflict) => {
      mocks.transaction.mockRejectedValueOnce(conflict);
      markRows.push({ period: currentMonth, observationRevision: revision });
      await expect(
        asOwner(() => confirmWealthReview(currentMonth, revision)),
      ).resolves.toEqual({ status: "confirmed", earned: false });
      expect(mocks.transaction).toHaveBeenCalledTimes(2);
      expect(mocks.monthlyReview).toHaveBeenCalledTimes(1);
      expect(insert).not.toHaveBeenCalled();
    },
  );

  it.each([
    null,
    "failure",
    {},
    { code: "unexpected" },
    { code: "23505" },
    { code: "23505", table: "account_achievements" },
    new Error("database"),
  ])(
    "surfaces non-retryable errors without an extra transaction %#",
    async (failure) => {
      mocks.transaction.mockRejectedValueOnce(failure);
      await expect(
        asOwner(() => confirmWealthReview(currentMonth, revision)),
      ).rejects.toBe(failure);
      expect(mocks.transaction).toHaveBeenCalledTimes(1);
    },
  );

  it("surfaces a repeated conflict instead of retrying indefinitely", async () => {
    const conflict = { code: "40001" };
    mocks.transaction
      .mockRejectedValueOnce(conflict)
      .mockRejectedValueOnce(conflict);
    await expect(
      asOwner(() => confirmWealthReview(currentMonth, revision)),
    ).rejects.toBe(conflict);
    expect(mocks.transaction).toHaveBeenCalledTimes(2);
  });
});

describe("automatic wealth based on recorded InvestLab positions", () => {
  const reconcile = () =>
    asOwner(() => reconcileExistingWealthReviewForAchievements("owner-1"));
  const date = "2026-12-05";
  const ticker = {
    product: "Index Fund fictício",
    assetCode: "FAKE11",
    institution: "Corretora fictícia",
  };
  const importedKey = importedReconciliationKey(ticker);
  const snapshot = (
    day: string,
    totalValue: string | null,
    valuationSource = "FECHAMENTO",
  ): MonthlyPortfolioSnapshot => ({
    id: "import-" + day,
    referenceDate: day,
    createdAt: day + "T12:00:00Z",
    importedAt: day + "T12:00:00Z",
    source: "B3",
    positions: [
      {
        ...ticker,
        identity: "known-imported-position",
        reconciliationAssetKey: importedKey,
        totalValue,
        valuationSource,
      },
    ],
  });
  const manual = (
    day: string,
    totalValue: string,
    duplicate = false,
  ): ManualPortfolioObservation => ({
    assetKey: "manual-position",
    assetCode: duplicate ? ticker.assetCode : "OUTR33",
    product: duplicate ? ticker.product : "Outra posição fictícia",
    currency: "BRL",
    totalValue,
    convertedValueBrl: null,
    positionDate: day,
    conversionDate: null,
    status: "ACTIVE",
    recordedAt: day + "T12:00:00Z",
  });
  const establishSource = (
    imports: MonthlyPortfolioSnapshot[],
    manualHistory: ManualPortfolioObservation[] = [],
    events: ReconciliationEvent[] = [],
    live = manualHistory.slice(-1),
  ) => {
    mocks.monthlyReview.mockImplementation(
      async (period, _request, include, binding) => {
        expect(binding.owner).toBe(getDataOwnerId());
        expect(binding.recordedScope).toBe(true);
        expect(include).toBe(false);
        return calculateMonthlyPortfolioReview(
          imports,
          period,
          manualHistory,
          live,
          events,
          include,
          binding,
        );
      },
    );
  };

  it("recognizes only R$10k and R$50k for R$80k from a normal import and matching-date manual entry, without waiting for close or attestation", async () => {
    establishSource([snapshot(date, "60000.00")], [manual(date, "20000.00")]);
    const results = await Promise.all([reconcile(), reconcile()]);
    expect(results.filter(({ earned }) => earned)).toHaveLength(1);
    await expect(reconcile()).resolves.toEqual({ earned: false });
    expect(badges.map(({ code }) => code)).toEqual([
      "wealth-10000",
      "wealth-50000",
    ]);
    expect(saveBadges).toHaveBeenCalledWith([
      {
        userId: "owner-1",
        code: "wealth-10000",
        recognition: "first-verified",
        deliveryKey: null,
      },
      {
        userId: "owner-1",
        code: "wealth-50000",
        recognition: "first-verified",
        deliveryKey: null,
      },
    ]);
    expect(saveConfirmation).not.toHaveBeenCalled();
    expect(
      filters.every(
        ({ table, params }) =>
          table === accountAchievements && params[0] === "owner-1",
      ),
    ).toBe(true);
  });

  it("uses the latest B3 and manual observations across month boundaries and returns the same read-only progress", async () => {
    establishSource(
      [snapshot("2026-11-30", "60000.00")],
      [manual(date, "20000.00")],
    );
    await expect(readRecordedWealthProgress("owner-1")).resolves.toBeNull();
    await expect(
      asOwner(() => readRecordedWealthProgress("owner-2")),
    ).resolves.toBeNull();
    await expect(
      asOwner(() => readRecordedWealthProgress("owner-1")),
    ).resolves.toBe(8_000_000n);
    expect(mocks.transaction).toHaveBeenCalledExactlyOnceWith(
      expect.any(Function),
      { accessMode: "read only", isolationLevel: "repeatable read" },
    );
    expect(insert).not.toHaveBeenCalled();
    await expect(reconcile()).resolves.toEqual({ earned: true });
    expect(saveBadges).toHaveBeenCalledWith([
      expect.objectContaining({
        code: "wealth-10000",
        recognition: "first-verified",
      }),
      expect.objectContaining({
        code: "wealth-50000",
        recognition: "first-verified",
        deliveryKey: null,
      }),
    ]);
    expect(saveConfirmation).not.toHaveBeenCalled();
  });

  it("never observes or writes for a different owner or without an owner", async () => {
    await expect(
      reconcileExistingWealthReviewForAchievements("owner-1"),
    ).resolves.toEqual({ earned: false });
    await expect(
      asOwner(() => reconcileExistingWealthReviewForAchievements("owner-2")),
    ).resolves.toEqual({ earned: false });
    await expect(
      asOwner(() => reconcileExistingWealthReviewForAchievements("")),
    ).resolves.toEqual({ earned: false });
    expect(mocks.client).not.toHaveBeenCalled();
  });

  it.each([
    "no-records",
    "future",
    "estimate",
    "undated-mixed",
    "duplicate",
    "missing-known",
    "untracked",
    "unknown-import-key",
    "repeated-imported",
  ] as const)(
    "does not count incomplete, future, estimated or overlapping evidence: %s",
    async (reason) => {
      const source = snapshot(date, "60000.00");
      const outsideDate = {
        ...manual("2026-12-06", "20000.00"),
        positionDate: "",
      };
      const current = manual(date, "20000.00");
      switch (reason) {
        case "no-records":
          establishSource([]);
          break;
        case "future":
          establishSource([snapshot("2026-12-08", "80000.00")]);
          break;
        case "estimate":
          establishSource([snapshot(date, "80000.00", "CDB_ESTIMATE")]);
          break;
        case "undated-mixed":
          establishSource([source], [outsideDate]);
          break;
        case "duplicate":
          establishSource([source], [manual(date, "40000.00", true)]);
          break;
        case "missing-known":
          establishSource([snapshot("2026-11-30", null)], [current]);
          break;
        case "untracked":
          establishSource(
            [source],
            [],
            [],
            [{ ...current, totalValue: null } as typeof current],
          );
          break;
        case "unknown-import-key":
          source.positions[0]!.reconciliationAssetKey = undefined;
          establishSource([source], [current]);
          break;
        case "repeated-imported":
          source.positions.push({ ...source.positions[0]! });
          establishSource([source]);
      }
      await expect(reconcile()).resolves.toEqual({ earned: false });
      expect(insert).not.toHaveBeenCalled();
      await expect(
        asOwner(() => readRecordedWealthProgress("owner-1")),
      ).resolves.toBeNull();
    },
  );

  it.each(["LINK", "SEPARATE"] as const)(
    "honors an existing exact %s reconciliation without treating it as a scope declaration",
    async (status) => {
      establishSource(
        [snapshot(date, "80000.00")],
        [manual(date, "30000.00", true)],
        [
          {
            id: "event",
            manualAssetKey: "manual-position",
            importedAssetKey: importedKey,
            status,
            effectiveFrom: date,
            recordedAt: date + "T13:00:00Z",
          },
        ],
      );
      await expect(reconcile()).resolves.toEqual({ earned: true });
      expect(badges.map(({ code }) => code)).toEqual(
        status === "LINK"
          ? ["wealth-10000", "wealth-50000"]
          : ["wealth-10000", "wealth-50000", "wealth-100000"],
      );
      expect(saveConfirmation).not.toHaveBeenCalled();
    },
  );

  it("records a genuine adjacent comparable crossing while keeping previously recognized levels", async () => {
    establishSource([
      snapshot("2026-11-30", "20000.00"),
      snapshot(date, "80000.00"),
    ]);
    badges.push({ code: "wealth-10000" });
    mocks.transaction.mockRejectedValueOnce({ code: "40001" });
    await expect(reconcile()).resolves.toEqual({ earned: true });
    expect(mocks.transaction).toHaveBeenCalledTimes(2);
    expect(saveBadges).toHaveBeenCalledExactlyOnceWith([
      {
        userId: "owner-1",
        code: "wealth-50000",
        recognition: "crossing",
        deliveryKey: null,
      },
    ]);
  });

  it("never labels valuation-method changes as a crossing even on adjacent valid months", async () => {
    establishSource([
      snapshot("2026-11-30", "20000.00", "MTM"),
      snapshot(date, "80000.00", "FECHAMENTO"),
    ]);
    badges.push({ code: "wealth-10000" });
    await expect(reconcile()).resolves.toEqual({ earned: true });
    expect(saveBadges).toHaveBeenCalledExactlyOnceWith([
      {
        userId: "owner-1",
        code: "wealth-50000",
        recognition: "first-verified",
        deliveryKey: null,
      },
    ]);
  });

  it("recognizes documented value after a gap, without asserting a crossing", async () => {
    establishSource([
      snapshot("2026-10-31", "20000.00"),
      snapshot(date, "80000.00"),
    ]);
    badges.push({ code: "wealth-10000" });
    await expect(reconcile()).resolves.toEqual({ earned: true });
    expect(saveBadges).toHaveBeenCalledExactlyOnceWith([
      {
        userId: "owner-1",
        code: "wealth-50000",
        recognition: "first-verified",
        deliveryKey: null,
      },
    ]);
  });
});

describe("historical recorded review still guards reconciliation", () => {
  const date = "2026-11-30";
  const snapshot = {
    id: "synthetic",
    referenceDate: date,
    createdAt: date,
    importedAt: date,
    source: "B3",
    positions: [
      {
        identity: "one",
        product: "Fundo fictício",
        assetCode: "FICT3",
        totalValue: "1000",
        valuationSource: "FECHAMENTO",
        reconciliationAssetKey: "original",
      },
    ],
  };
  const manual: ManualPortfolioObservation = {
    assetKey: "manual",
    product: "Fundo fictício",
    assetCode: "FICT3",
    currency: "BRL",
    totalValue: "2000",
    convertedValueBrl: null,
    positionDate: date,
    conversionDate: null,
    status: "ACTIVE",
    recordedAt: date,
  };
  const link = {
    id: "test-link",
    importedAssetKey: "original",
    manualAssetKey: "manual",
    status: "SEPARATE" as const,
    effectiveFrom: date,
    recordedAt: date,
  };
  it("uses the dated historical duplicate resolver independently of current assembly", () => {
    for (const mode of ["separate", "unknown-key", "overlap"] as const) {
      const capture = vi.fn();
      const source =
        mode === "unknown-key"
          ? {
              ...snapshot,
              positions: [
                {
                  ...snapshot.positions[0]!,
                  reconciliationAssetKey: undefined,
                },
              ],
            }
          : snapshot;
      const events: ReconciliationEvent[] =
        mode === "overlap"
          ? [
              { ...link, status: "LINK" },
              {
                ...link,
                id: "second",
                status: "LINK",
                manualAssetKey: "other",
              },
            ]
          : [link];
      calculateMonthlyPortfolioReview(
        [source],
        date.slice(0, 7),
        [manual],
        [manual],
        events,
        false,
        { owner: "owner-1", recordedScope: true, capture },
      );
      if (mode === "separate")
        expect(
          capture.mock.calls[0]?.[0]?.observation.displayedValueCents,
        ).toBe(300_000n);
      else expect(capture).toHaveBeenCalledExactlyOnceWith(null);
    }
  });
});

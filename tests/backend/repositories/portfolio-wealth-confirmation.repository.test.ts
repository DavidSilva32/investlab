import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AttestableWealthObservation } from "@/backend/services/wealth-observation-proof";
import {
  confirmWealthReview,
  getWealthReview,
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
const saveBadges = vi.fn((_values: unknown) => ({
  onConflictDoNothing: async () => undefined,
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
  it("records ownership and opaque proof only, queues the largest first celebration, and ignores unrelated badges", async () => {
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
        deliveryKey: expect.any(String),
      },
      {
        userId: "owner-1",
        code: "wealth-50000",
        recognition: "first-verified",
        deliveryKey: expect.any(String),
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

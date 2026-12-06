import { beforeEach, expect, it, vi } from "vitest";
import { reserveVerifiedAwardRepository as repo } from "@/backend/repositories/reserve-verified-award.repository";
import { runWithDataOwner } from "@/infrastructure/auth/data-owner-context";
import {
  accountAchievements,
  emergencyReserveSettings,
  portfolioObjectiveBalanceReferences,
  portfolioObjectives,
  reserveAchievementVerificationAnchors,
} from "@/infrastructure/database/schema";
import { createHash } from "node:crypto";

const mock = vi.hoisted(() => ({
  transaction: vi.fn(),
  lock: vi.fn(),
  monthLocks: vi.fn(),
  proof: vi.fn(),
  unlock: vi.fn(),
}));
vi.mock("@/infrastructure/database/client", () => ({
  getDatabaseClient: () => mock,
}));
vi.mock("@/backend/repositories/financial-month-close.repository", () => ({
  financialMonthCloseRepository: {
    acquireFinancialWriteLock: mock.lock,
    acquireMonthLocks: mock.monthLocks,
  },
}));
vi.mock("@/backend/repositories/financial-paid-essential.repository", () => ({
  loadConfirmedPaidEssentialMonth: mock.proof,
}));
vi.mock("@/backend/repositories/reserve-achievement.repository", () => ({
  reserveAchievementRepository: { unlock: mock.unlock },
}));
vi.mock("@/lib/valuation-date", async (load) => ({
  ...(await load<typeof import("@/lib/valuation-date")>()),
  todayInSaoPaulo: () => "2026-12-15",
}));

const months = ["2026-09", "2026-10", "2026-11"];
const digest = (threshold: bigint) =>
  createHash("sha256")
    .update(
      JSON.stringify({
        version: 1,
        evidence: months.map((month) => [month, "observed-" + month]),
        threshold: threshold.toString(),
      }),
    )
    .digest("hex");
const current = {
  id: "current",
  observedOn: "2026-12-12",
  amountCents: "30000",
  recordedAt: new Date("2026-12-12"),
};
const legacy = {
  id: "legacy",
  observedOn: "2026-12-01",
  amountCents: "28000",
  recordedAt: new Date("2026-12-01"),
};
const verify = () => runWithDataOwner("fictitious", () => repo.verify());

function fixture(
  options: {
    existing?: boolean;
    objectiveMissing?: boolean;
    balances?: Array<Array<typeof current>>;
    settings?: {
      monthlyExpenses: string | null;
      targetMonths: number | null;
      updatedAt: Date;
    };
    anchor?: { lastBalanceReferenceId: string | null; proofDigest: string };
  } = {},
) {
  const balanceRows = [...(options.balances ?? [[current]])];
  const select = vi.fn(() => ({
    from: (table: unknown) => ({
      innerJoin: () => ({
        where: () => ({
          orderBy: () => ({ limit: async () => balanceRows.shift() ?? [] }),
        }),
      }),
      where: () => {
        if (table === portfolioObjectives)
          return {
            for: async () =>
              options.objectiveMissing ? [] : [{ id: "reserve" }],
          };
        if (table === emergencyReserveSettings)
          return {
            for: async () => (options.settings ? [options.settings] : []),
          };
        if (table === accountAchievements)
          return Promise.resolve(
            options.existing ? [{ code: "reserve-lighthouse" }] : [],
          );
        return Promise.resolve(options.anchor ? [options.anchor] : []);
      },
    }),
  }));
  const upsert = vi.fn();
  const values = vi.fn(() => ({ onConflictDoUpdate: upsert }));
  const insert = vi.fn(() => ({ values }));
  const tx = { select, insert };
  mock.transaction.mockImplementation((callback) => callback(tx));
  return { tx, insert, values, upsert };
}

beforeEach(() => {
  vi.resetAllMocks();
  mock.proof.mockImplementation((_tx, _owner, month) =>
    Promise.resolve({ amountCents: 10_000n, revision: "observed-" + month }),
  );
});

it("grants a complete first verified reserve using exactly three closed months, storing metadata not balance", async () => {
  const { tx, insert, values } = fixture();
  await expect(verify()).resolves.toEqual({ status: "earned" });
  expect(mock.lock).toHaveBeenCalledWith(tx, "fictitious");
  expect(mock.monthLocks).toHaveBeenCalledWith(tx, "fictitious", months);
  expect(mock.proof.mock.calls.map(([, , month]) => month)).toEqual(months);
  expect(insert).toHaveBeenCalledWith(reserveAchievementVerificationAnchors);
  expect(values).toHaveBeenCalledWith({
    userId: "fictitious",
    lastBalanceReferenceId: "current",
    proofDigest: digest(30_000n),
  });
  expect(mock.unlock).toHaveBeenCalledWith(tx, "first-verified");
});

it("does not rerun evidence or issue an award already in the private collection", async () => {
  fixture({ existing: true });
  await expect(verify()).resolves.toEqual({ status: "already-earned" });
  expect(mock.proof).not.toHaveBeenCalled();
  expect(mock.unlock).not.toHaveBeenCalled();
});

it.each([
  { objectiveMissing: true },
  { balances: [[]] },
  { balances: [[{ ...current, observedOn: "2026-12-32" }]] },
  { balances: [[{ ...current, observedOn: "2026-11-29" }]] },
  { balances: [[{ ...current, observedOn: "2026-12-16" }]] },
])(
  "blocks absent, stale or future reserve observations (%j)",
  async (options) => {
    const { insert } = fixture(options);
    await expect(verify()).resolves.toEqual({ status: "balance-unavailable" });
    expect(insert).not.toHaveBeenCalled();
    expect(mock.proof).not.toHaveBeenCalled();
  },
);

it.each([null, { amountCents: 0n, revision: "fiction" }])(
  "blocks a missing proof in the middle month",
  async (missing) => {
    const { insert } = fixture();
    mock.proof
      .mockResolvedValueOnce({ amountCents: 10_000n, revision: "first" })
      .mockResolvedValueOnce(missing);
    await expect(verify()).resolves.toEqual({ status: "expenses-unverified" });
    expect(insert).not.toHaveBeenCalled();
  },
);

it("honors a personal target above the proved three-month floor", async () => {
  const { values } = fixture({
    settings: {
      monthlyExpenses: "75.00",
      targetMonths: 5,
      updatedAt: new Date("2026-11-01"),
    },
  });
  await expect(verify()).resolves.toEqual({ status: "below-threshold" });
  expect(values).toHaveBeenCalledWith(
    expect.objectContaining({ proofDigest: digest(37_500n) }),
  );
  expect(mock.unlock).not.toHaveBeenCalled();
});

it("does not use a six-month display default or a configured goal below the proved floor", async () => {
  for (const settings of [
    {
      monthlyExpenses: "1.00",
      targetMonths: 3,
      updatedAt: new Date("2026-11-01"),
    },
    {
      monthlyExpenses: "999.00",
      targetMonths: null,
      updatedAt: new Date("2026-11-01"),
    },
    {
      monthlyExpenses: null,
      targetMonths: 6,
      updatedAt: new Date("2026-11-01"),
    },
  ]) {
    const { values } = fixture({ settings });
    await expect(verify()).resolves.toEqual({ status: "earned" });
    expect(values).toHaveBeenCalledWith(
      expect.objectContaining({ proofDigest: digest(30_000n) }),
    );
  }
});

it("does not treat re-saving a balance after a settings edit as legacy proof", async () => {
  const settings = {
    monthlyExpenses: "60.00",
    targetMonths: 3,
    updatedAt: new Date("2026-12-10"),
  };
  const { values } = fixture({
    settings,
    balances: [[current], [{ ...legacy, amountCents: current.amountCents }]],
  });
  await expect(verify()).resolves.toEqual({ status: "crossing-unproven" });
  expect(values).toHaveBeenCalled();
  expect(mock.unlock).not.toHaveBeenCalled();
});

it("keeps an existing anchor unchanged when the same receipt and proof are verified again", async () => {
  const { insert } = fixture({
    anchor: {
      lastBalanceReferenceId: current.id,
      proofDigest: digest(30_000n),
    },
    balances: [[current], [current]],
  });
  await expect(verify()).resolves.toEqual({ status: "crossing-unproven" });
  expect(insert).not.toHaveBeenCalled();
});

it("allows a genuine increase in a later dated receipt with the same proof", async () => {
  const { tx } = fixture({
    anchor: { lastBalanceReferenceId: legacy.id, proofDigest: digest(30_000n) },
    balances: [[current], [legacy]],
  });
  await expect(verify()).resolves.toEqual({ status: "earned" });
  expect(mock.unlock).toHaveBeenCalledWith(tx, "crossing");
});

it.each([null, legacy.id])(
  "fails closed if anchor proof changes or a linked receipt was erased",
  async (lastBalanceReferenceId) => {
    fixture({
      anchor: {
        lastBalanceReferenceId,
        proofDigest: lastBalanceReferenceId ? "stale" : digest(30_000n),
      },
      balances: [[current], [legacy]],
    });
    await expect(verify()).resolves.toEqual({ status: "crossing-unproven" });
    expect(mock.unlock).not.toHaveBeenCalled();
  },
);

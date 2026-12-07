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
        if (table === portfolioObjectives) {
          const rows = options.objectiveMissing ? [] : [{ id: "reserve" }];
          return Object.assign(Promise.resolve(rows), {
            for: async () => rows,
          });
        }
        if (table === emergencyReserveSettings) {
          const rows = options.settings ? [options.settings] : [];
          return Object.assign(Promise.resolve(rows), {
            for: async () => rows,
          });
        }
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
  { balances: [[{ ...current, observedOn: "2026-12-16" }]] },
])("blocks absent or future reserve observations (%j)", async (options) => {
  const { insert } = fixture(options);
  await expect(verify()).resolves.toEqual({ status: "balance-unavailable" });
  expect(insert).not.toHaveBeenCalled();
  expect(mock.proof).not.toHaveBeenCalled();
});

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
      monthlyExpenses: "90.00",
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

const historical = {
  ...current,
  observedOn: "2026-11-14",
  recordedAt: new Date("2026-12-15T14:00:00Z"),
};
const historicalMonths = ["2026-08", "2026-09", "2026-10"];

it("uses three months strictly before the older observed date and recognizes only a first verified reserve", async () => {
  const { tx, values } = fixture({ balances: [[historical]] });
  await expect(verify()).resolves.toEqual({ status: "earned" });
  expect(mock.monthLocks).toHaveBeenCalledWith(
    tx,
    "fictitious",
    historicalMonths,
  );
  expect(mock.proof.mock.calls.map(([, , month]) => month)).toEqual(
    historicalMonths,
  );
  expect(mock.unlock).toHaveBeenCalledWith(tx, "first-verified");
  expect(values).toHaveBeenCalledWith({
    userId: "fictitious",
    lastBalanceReferenceId: historical.id,
    proofDigest: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
});

it("rejects using a historical reference for an anchored crossing", async () => {
  const { insert } = fixture({
    anchor: { lastBalanceReferenceId: legacy.id, proofDigest: digest(30_000n) },
    balances: [[historical]],
  });
  await expect(verify()).resolves.toEqual({ status: "balance-unavailable" });
  expect(mock.proof).not.toHaveBeenCalled();
  expect(insert).not.toHaveBeenCalled();
});

it.each([null, { amountCents: 0n, revision: "fiction" }])(
  "never anchors incomplete historical proof",
  async (missing) => {
    const { insert } = fixture({ balances: [[historical]] });
    mock.proof.mockResolvedValueOnce(missing);
    await expect(verify()).resolves.toEqual({ status: "expenses-unverified" });
    expect(insert).not.toHaveBeenCalled();
  },
);

it("honors a higher goal demonstrably configured as of the historical reference, without anchoring a miss", async () => {
  const { insert } = fixture({
    settings: {
      monthlyExpenses: "150.00",
      targetMonths: 3,
      // 23:59 on 14 November in São Paulo.
      updatedAt: new Date("2026-11-15T02:59:59Z"),
    },
    balances: [[historical]],
  });
  await expect(verify()).resolves.toEqual({ status: "below-threshold" });
  expect(mock.unlock).not.toHaveBeenCalled();
  expect(insert).not.toHaveBeenCalled();
});

it.each([
  {
    observedOn: "2026-11-14",
    recordedAt: "2026-12-15T14:00:00Z",
    updatedAt: "2026-11-15T03:00:00Z",
  },
  {
    observedOn: "2026-11-14",
    recordedAt: "2026-11-14T12:00:00Z",
    updatedAt: "2026-11-14T12:00:00Z",
  },
  {
    observedOn: "2026-11-14",
    recordedAt: "2026-11-14T12:00:00Z",
    updatedAt: "2026-11-14T13:00:00Z",
  },
])(
  "rejects a setting that cannot be established as of both historical observation and recording (%j)",
  async ({ observedOn, recordedAt, updatedAt }) => {
    const { insert } = fixture({
      settings: {
        monthlyExpenses: "2.00",
        targetMonths: null,
        updatedAt: new Date(updatedAt),
      },
      balances: [
        [{ ...historical, observedOn, recordedAt: new Date(recordedAt) }],
      ],
    });
    await expect(verify()).resolves.toEqual({ status: "crossing-unproven" });
    expect(mock.unlock).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  },
);

it("uses three times the saved expense as a floor even when no paid month has been formally classified", async () => {
  const { values } = fixture({
    settings: {
      monthlyExpenses: "100.00",
      targetMonths: null,
      updatedAt: new Date("2026-11-10T12:00:00Z"),
    },
    balances: [[historical]],
  });
  mock.proof.mockResolvedValue(null);
  await expect(verify()).resolves.toEqual({ status: "earned" });
  expect(values).toHaveBeenCalledWith({
    userId: "fictitious",
    lastBalanceReferenceId: historical.id,
    proofDigest: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
  expect(mock.unlock).toHaveBeenCalledWith(
    expect.any(Object),
    "first-verified",
  );
});

it.each(["0.00", "-1.00"])(
  "rejects a non-positive expense baseline (%s) without complete classifications",
  async (monthlyExpenses) => {
    const { insert } = fixture({
      settings: {
        monthlyExpenses,
        targetMonths: 6,
        updatedAt: new Date("2026-11-10T12:00:00Z"),
      },
      balances: [[historical]],
    });
    mock.proof.mockResolvedValue(null);
    await expect(verify()).resolves.toEqual({ status: "expenses-unverified" });
    expect(insert).not.toHaveBeenCalled();
  },
);

it("does not sum a partial paid-month series into the recorded baseline", async () => {
  fixture({
    settings: {
      monthlyExpenses: "100.00",
      targetMonths: 1,
      updatedAt: new Date("2026-11-10T12:00:00Z"),
    },
    balances: [[historical]],
  });
  mock.proof
    .mockResolvedValueOnce({ amountCents: 50000n, revision: "not-all" })
    .mockResolvedValueOnce(null);
  await expect(verify()).resolves.toEqual({ status: "earned" });
});

it("does not let complete lower paid expenses replace a higher recorded baseline", async () => {
  const { insert } = fixture({
    settings: {
      monthlyExpenses: "110.00",
      targetMonths: null,
      updatedAt: new Date("2026-11-10T12:00:00Z"),
    },
    balances: [[historical]],
  });
  await expect(verify()).resolves.toEqual({ status: "below-threshold" });
  expect(insert).not.toHaveBeenCalled();
});

it("does not let a lower recorded baseline replace the complete paid-expense floor", async () => {
  const { insert } = fixture({
    settings: {
      monthlyExpenses: "90.00",
      targetMonths: 2,
      updatedAt: new Date("2026-11-10T12:00:00Z"),
    },
    balances: [[{ ...historical, amountCents: "29999" }]],
  });
  await expect(verify()).resolves.toEqual({ status: "below-threshold" });
  expect(insert).not.toHaveBeenCalled();
});

const progress = () =>
  runWithDataOwner("fictitious", () => repo.readProgress());

it("reads the exact positive reserve proof in one private read-only snapshot without acquiring write locks or emitting an award", async () => {
  const { tx, insert } = fixture({
    balances: [[{ ...current, amountCents: "22500" }]],
  });
  await expect(progress()).resolves.toBe(75);
  expect(mock.transaction).toHaveBeenCalledWith(expect.any(Function), {
    accessMode: "read only",
    isolationLevel: "repeatable read",
  });
  expect(mock.proof.mock.calls).toEqual(
    months.map((month) => [tx, "fictitious", month, "2026-12-15"]),
  );
  expect(mock.lock).not.toHaveBeenCalled();
  expect(mock.monthLocks).not.toHaveBeenCalled();
  expect(insert).not.toHaveBeenCalled();
  expect(mock.unlock).not.toHaveBeenCalled();
});

it("returns unknown without an ambient data owner, used observation or complete proof", async () => {
  fixture();
  await expect(repo.readProgress()).rejects.toThrow();
  expect(mock.transaction).not.toHaveBeenCalled();
  fixture({ balances: [[]] });
  await expect(progress()).resolves.toBeNull();
  fixture();
  mock.proof.mockResolvedValue(null);
  await expect(progress()).resolves.toBeNull();
});

it("uses the configured higher goal on the recorded historical date without fabricating a balance or proof date", async () => {
  fixture({
    balances: [[historical]],
    settings: {
      monthlyExpenses: "100.00",
      targetMonths: 4,
      updatedAt: new Date("2026-11-14T12:00:00Z"),
    },
  });
  mock.proof.mockResolvedValue(null);
  await expect(progress()).resolves.toBe(75);
  expect(mock.proof).toHaveBeenCalledWith(
    expect.any(Object),
    "fictitious",
    "2026-08",
    "2026-12-15",
  );
});

it("returns unknown for a historical reference after a recorded goal has been superseded", async () => {
  fixture({
    balances: [[historical]],
    settings: {
      monthlyExpenses: "1.00",
      targetMonths: 3,
      updatedAt: new Date("2026-12-02T12:00:00Z"),
    },
  });
  await expect(progress()).resolves.toBeNull();
});

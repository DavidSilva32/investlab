import { beforeEach, expect, it, vi } from "vitest";
import { eq, and } from "drizzle-orm";
import {
  monthlyContributions as table,
  monthlyContributionTargets as targetTable,
} from "@/infrastructure/database/schema";

const m = vi.hoisted(() => ({
  select: vi.fn(),
  insert: vi.fn(),
  where: vi.fn(),
  limit: vi.fn(),
  set: vi.fn(),
  conflict: vi.fn(),
  returning: vi.fn(),
}));
vi.mock("@/infrastructure/database/client", () => ({
  getDatabaseClient: () => m,
}));
import { monthlyContributionRepository as repository } from "@/backend/repositories/monthly-contribution.repository";
import { runWithDataOwner } from "@/infrastructure/auth/data-owner-context";

const record = {
  month: "2026-01",
  userId: "customer",
  amountCents: 0,
  source: "client_reported",
  confirmedAt: new Date("2026-01-20T13:00:00Z"),
} as const;
beforeEach(() => {
  vi.resetAllMocks();
  m.select.mockReturnValue({ from: () => ({ where: m.where }) });
  m.where.mockReturnValue({ limit: m.limit });
  m.insert.mockReturnValue({ values: m.set });
  m.set.mockReturnValue({ onConflictDoUpdate: m.conflict });
  m.conflict.mockReturnValue({ returning: m.returning });
});

it("returns missing or explicit zero for only the owner and month requested", async () => {
  m.limit.mockResolvedValueOnce([]).mockResolvedValueOnce([record]);
  expect(
    await runWithDataOwner("other", () => repository.read(record.month)),
  ).toBeNull();
  expect(m.where).toHaveBeenCalledWith(
    and(eq(table.userId, "other"), eq(table.month, record.month)),
  );
  expect(
    await runWithDataOwner("customer", () => repository.read(record.month, m)),
  ).toEqual({
    month: record.month,
    source: "client_reported",
    amountCents: "0",
    confirmedAt: record.confirmedAt.toISOString(),
  });
});

it("upserts the cumulative amount on the monthly owner key", async () => {
  m.returning.mockResolvedValue([{ ...record, amountCents: 1000000 }]);
  expect(
    await runWithDataOwner("customer", () =>
      repository.save(record.month, "1000000"),
    ),
  ).toMatchObject({ amountCents: "1000000" });
  expect(m.set).toHaveBeenCalledWith({
    userId: "customer",
    month: record.month,
    amountCents: 1000000,
    confirmedAt: expect.any(Date),
  });
  expect(m.conflict).toHaveBeenCalledWith({
    target: [table.userId, table.month],
    set: { amountCents: 1000000, confirmedAt: expect.any(Date) },
  });
});

it("persists goals only for the owner and month, without touching the reported contribution", async () => {
  m.limit.mockResolvedValueOnce([]).mockResolvedValueOnce([record]);
  expect(
    await runWithDataOwner("other", () => repository.readTarget(record.month)),
  ).toBeNull();
  expect(m.where).toHaveBeenCalledWith(
    and(eq(targetTable.userId, "other"), eq(targetTable.month, record.month)),
  );
  expect(
    await runWithDataOwner("customer", () =>
      repository.readTarget(record.month, m),
    ),
  ).toEqual({ month: record.month, amountCents: "0" });
  expect(
    await runWithDataOwner("customer", () =>
      repository.saveTarget(record.month, "800000"),
    ),
  ).toEqual({ month: record.month, amountCents: "800000" });
  expect(m.insert).toHaveBeenCalledWith(targetTable);
  expect(m.set).toHaveBeenCalledWith({
    userId: "customer",
    month: record.month,
    amountCents: 800000,
  });
  expect(m.conflict).toHaveBeenCalledWith({
    target: [targetTable.userId, targetTable.month],
    set: { amountCents: 800000 },
  });
});

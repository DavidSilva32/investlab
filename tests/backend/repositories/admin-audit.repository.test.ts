import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, expect, it, vi } from "vitest";
import { AdminAuditRepository } from "@/backend/repositories/admin-audit.repository";
import { adminAuditEvents } from "@/infrastructure/database/schema";

const database = vi.hoisted(() => ({
  insert: vi.fn(),
  select: vi.fn(),
  delete: vi.fn(),
}));
vi.mock("@/infrastructure/database/client", () => ({
  getDatabaseClient: () => database,
}));

const repo = new AdminAuditRepository();
const now = new Date("2026-12-05T07:00:00Z");
const dialect = new PgDialect();
beforeEach(() => vi.resetAllMocks());

it("only stores audited identifiers and approved metadata", async () => {
  const values = vi.fn();
  const tx = { insert: vi.fn().mockReturnValue({ values }) };
  const event = {
    actorId: "admin-fixture",
    action: "SUPPORT_STARTED",
    targetId: "customer-fixture",
    result: "APPLIED",
    supportReason: "HELP_REQUEST",
    unrelatedBody: "should not reach persistence",
  } as const;
  await repo.append(event, tx);
  expect(tx.insert).toHaveBeenCalledExactlyOnceWith(adminAuditEvents);
  expect(values).toHaveBeenCalledExactlyOnceWith([
    {
      actorId: event.actorId,
      action: event.action,
      targetId: event.targetId,
      result: event.result,
      supportReason: event.supportReason,
    },
  ]);
  expect(database.insert).not.toHaveBeenCalled();
  database.insert.mockReturnValue({ values });
  await repo.append({
    actorId: "admin-fixture",
    action: "ACCOUNT_UPDATED",
    targetId: null,
    result: "DENIED",
  });
  expect(database.insert).toHaveBeenCalledOnce();
});

it("enforces bounded reads, optional filters and the retention cutoff in the query", async () => {
  const results = Array.from({ length: 51 }, (_, id) => ({
    id: `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`,
  }));
  const limit = vi.fn().mockResolvedValue(results);
  const where = vi
    .fn()
    .mockReturnValue({ orderBy: vi.fn().mockReturnValue({ limit }) });
  database.select.mockReturnValue({
    from: vi
      .fn()
      .mockReturnValue({ leftJoin: vi.fn().mockReturnValue({ where }) }),
  });
  const response = await repo.list(
    {
      from: new Date("2026-01-01"),
      actorId: "fixture-admin",
      action: "ACCOUNT_UPDATED",
      until: now,
    },
    now,
  );
  expect(response.events).toHaveLength(50);
  expect(response.hasMore).toBe(true);
  expect(Buffer.from(response.nextCursor!, "base64url").toString()).toBe(
    results[49]!.id,
  );
  expect(limit).toHaveBeenCalledExactlyOnceWith(51);
  const predicate = dialect.sqlToQuery(where.mock.calls[0]![0]);
  expect(predicate.sql).toContain("occurredAt");
  expect(predicate.params).toContain("fixture-admin");
  expect(predicate.params).toContain("ACCOUNT_UPDATED");
  expect(predicate.params).toContain("2026-09-06T07:00:00.000Z");
  await repo.list({ from: new Date("2026-12-01T00:00:00Z") }, now);
  expect(dialect.sqlToQuery(where.mock.calls[1]![0]).params).toEqual([
    "2026-12-01T00:00:00.000Z",
  ]);
  await repo.list({}, now);
  expect(dialect.sqlToQuery(where.mock.calls[2]![0]).params).toEqual([
    "2026-09-06T07:00:00.000Z",
  ]);
  limit.mockResolvedValueOnce(results.slice(50));
  const earlier = await repo.list(
    { olderThanId: results[49]!.id, actorId: "fixture-admin" },
    now,
  );
  expect(earlier).toEqual({
    events: [results[50]],
    hasMore: false,
    nextCursor: null,
  });
  const earlierQuery = dialect.sqlToQuery(where.mock.calls[3]![0]);
  expect(earlierQuery.sql).toContain(
    '"admin_audit_events"."occurredAt", "admin_audit_events"."id") < (',
  );
  expect(earlierQuery.sql).toContain('SELECT anchor."occurredAt", anchor.id');
  expect(earlierQuery.params).toEqual([
    "2026-09-06T07:00:00.000Z",
    results[49]!.id,
    "fixture-admin",
  ]);
});

it("purges only entries older than the retention window", async () => {
  const where = vi.fn().mockResolvedValue(undefined);
  database.delete.mockReturnValue({ where });
  await repo.purgeExpired(now);
  expect(database.delete).toHaveBeenCalledExactlyOnceWith(adminAuditEvents);
  const predicate = dialect.sqlToQuery(where.mock.calls[0]![0]);
  expect(predicate.sql).toContain(" < ");
  expect(predicate.params).toEqual(["2026-09-06T07:00:00.000Z"]);
});

it("defines indexed retention and constrained audit actions without storing sensitive fields", () => {
  const table = getTableConfig(adminAuditEvents);
  expect(table.checks.map((check) => check.name)).toEqual([
    "admin_audit_events_action_check",
    "admin_audit_events_result_check",
    "admin_audit_events_reason_check",
  ]);
  expect(table.indexes.map((index) => index.config.name)).toContain(
    "admin_audit_events_occurred_idx",
  );
  expect(table.columns.map((column) => column.name)).toEqual([
    "id",
    "occurredAt",
    "actorId",
    "targetId",
    "action",
    "result",
    "supportReason",
  ]);
});

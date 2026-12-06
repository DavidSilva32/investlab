import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vitest";
import {
  declareFinancialSourceScope,
  loadFinancialSourceScope,
} from "@/backend/repositories/financial-source-scope.repository";
import { runWithDataOwner } from "@/infrastructure/auth/data-owner-context";
import { financialMonthScopeDeclarations } from "@/infrastructure/database/schema";

const deps = vi.hoisted(() => ({
  database: vi.fn(),
  writeLock: vi.fn(),
  monthLocks: vi.fn(),
}));
vi.mock("@/infrastructure/database/client", () => ({
  getDatabaseClient: deps.database,
}));
vi.mock("@/backend/repositories/financial-month-close.repository", () => ({
  financialMonthCloseRepository: {
    acquireFinancialWriteLock: deps.writeLock,
    acquireMonthLocks: deps.monthLocks,
  },
}));

const month = "2026-02";
const owner = "owner-fixture";
const asOwner = <T>(operation: () => T) => runWithDataOwner(owner, operation);
type Declaration = {
  scopeRevision: string;
  outsideSources: "reported" | "none-known";
};
const psql = new PgDialect();
function fixture() {
  const rows = [
    {
      kind: "CARD",
      label: "Cartão antigo",
      declared_period: false,
      review_recorded: false,
    },
    {
      kind: "ACCOUNT",
      label: null,
      declared_period: false,
      review_recorded: false,
    },
    {
      kind: "ACCOUNT",
      label: "Banco conferido",
      declared_period: true,
      review_recorded: true,
    },
    {
      kind: "ACCOUNT",
      label: "Banco a conferir",
      declared_period: true,
      review_recorded: false,
    },
    {
      kind: "ACCOUNT",
      label: "Banco sem extrato",
      declared_period: false,
      review_recorded: false,
    },
  ];
  const execute = vi.fn(async (_query: SQL) => ({ rows }));
  const read = vi.fn<() => Promise<Declaration[]>>().mockResolvedValue([]);
  const where = vi.fn((_condition: SQL) => ({ limit: read }));
  const from = vi.fn(() => ({ where }));
  const select = vi.fn(() => ({ from }));
  const upsert = vi.fn().mockResolvedValue(undefined);
  const values = vi.fn(() => ({ onConflictDoUpdate: upsert }));
  const insert = vi.fn(() => ({ values }));
  const tx = { execute, insert };
  const transaction = vi.fn((operation: (db: typeof tx) => unknown) =>
    operation(tx),
  );
  deps.database.mockReturnValue({ execute, select, transaction });
  return { execute, read, where, from, upsert, values, insert, tx };
}
beforeEach(() => vi.resetAllMocks());

it("maps only owner-bound sources and distinguishes unresolved, stale and saved declarations", async () => {
  const { execute, read, where, from } = fixture();
  const initial = await asOwner(() => loadFinancialSourceScope(month));
  expect(initial).toMatchObject({ month, declaration: { state: "absent" } });
  expect(initial.sources.map(({ status }) => status)).toEqual([
    "card-proof-unavailable",
    "unidentified",
    "review-recorded",
    "statement-needs-review",
    "statement-missing",
  ]);
  expect(initial.revision).toMatch(/^[a-f0-9]{64}$/);
  const query = psql.sqlToQuery(execute.mock.calls[0][0]);
  expect(query.params).toEqual(
    expect.arrayContaining([owner, month, "2026-02-01", "2026-02-28"]),
  );
  expect(query.sql).toContain('"userId"');
  expect(from).toHaveBeenCalledWith(financialMonthScopeDeclarations);
  expect(psql.sqlToQuery(where.mock.calls[0][0]).params).toEqual([
    owner,
    month,
  ]);
  read
    .mockResolvedValueOnce([
      { scopeRevision: "old", outsideSources: "reported" },
    ])
    .mockResolvedValueOnce([
      { scopeRevision: initial.revision, outsideSources: "none-known" },
    ]);
  expect(
    (await asOwner(() => loadFinancialSourceScope(month))).declaration,
  ).toEqual({ state: "stale" });
  expect(
    (await asOwner(() => loadFinancialSourceScope(month))).declaration,
  ).toEqual({ state: "saved", outsideSources: "none-known" });
});

it("locks and rejects changes before saving only current declaration metadata", async () => {
  const { insert, values, upsert, tx } = fixture();
  const { revision } = await asOwner(() => loadFinancialSourceScope(month));
  expect(
    await asOwner(() =>
      declareFinancialSourceScope(month, "old", "none-known"),
    ),
  ).toBeNull();
  expect(insert).not.toHaveBeenCalled();
  expect(deps.writeLock).toHaveBeenCalledWith(tx, owner);
  expect(deps.monthLocks).toHaveBeenCalledWith(tx, owner, [month]);
  expect(deps.writeLock.mock.invocationCallOrder[0]).toBeLessThan(
    deps.monthLocks.mock.invocationCallOrder[0],
  );
  expect(
    await asOwner(() =>
      declareFinancialSourceScope(month, revision, "reported"),
    ),
  ).toMatchObject({
    revision,
    declaration: { state: "saved", outsideSources: "reported" },
  });
  expect(insert).toHaveBeenCalledExactlyOnceWith(
    financialMonthScopeDeclarations,
  );
  expect(values).toHaveBeenCalledExactlyOnceWith({
    userId: owner,
    month,
    scopeRevision: revision,
    outsideSources: "reported",
  });
  expect(psql.sqlToQuery(upsert.mock.calls[0][0].setWhere).params).toEqual([
    revision,
    "reported",
  ]);
});

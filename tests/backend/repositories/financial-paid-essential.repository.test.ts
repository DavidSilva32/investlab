import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vitest";
import {
  confirmPaidEssentialReview,
  getPaidEssentialReview,
  loadConfirmedPaidEssentialMonth,
} from "@/backend/repositories/financial-paid-essential.repository";
import { runWithDataOwner } from "@/infrastructure/auth/data-owner-context";
import { financialPaidEssentialReviews } from "@/infrastructure/database/schema";
import type { FinancialSourceScope } from "@/lib/financial-source-scope";
import type { EssentialExpenseSelection } from "@/lib/paid-essential-expense-review";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  scope: vi.fn(),
  writeLock: vi.fn(),
  monthLocks: vi.fn(),
}));
vi.mock("@/infrastructure/database/client", () => ({
  getDatabaseClient: () => ({ transaction: mocks.transaction }),
}));
vi.mock("@/backend/repositories/financial-source-scope.repository", () => ({
  readFinancialSourceScope: mocks.scope,
}));
vi.mock("@/backend/repositories/financial-month-close.repository", () => ({
  financialMonthCloseRepository: {
    acquireFinancialWriteLock: mocks.writeLock,
    acquireMonthLocks: mocks.monthLocks,
  },
}));
vi.mock("@/lib/valuation-date", () => ({
  todayInSaoPaulo: () => "2026-12-06",
}));

type Existing = { revision: string; choices: EssentialExpenseSelection[] };
type DbRead = Parameters<typeof loadConfirmedPaidEssentialMonth>[0];
const dbDialect = new PgDialect();
const month = "2026-11";
const today = "2026-12-06";
const owner = "owner-fixture";
const account = "Conta fictícia";
const scope: FinancialSourceScope = {
  month,
  sources: [
    { kind: "ACCOUNT", label: account, status: "review-recorded" },
    {
      kind: "CARD",
      label: "Cartão conhecido",
      status: "card-proof-unavailable",
    },
  ],
  revision: "a".repeat(64),
  declaration: { state: "saved", outsideSources: "none-known" },
};
const entries = ["expense-a", "expense-b"].map((id, index) => ({
  id,
  account,
  kind: "EXPENSE",
  channel: "ACCOUNT",
  paidOn: "2026-11-15",
  amount: index === 0 ? "35.00" : "15.10",
  description: "Gasto fictício",
  categoryId: "k",
  reviewStatus: "NONE",
  cardSettlementStatus: null,
  updatedAt: "2026-11-17T00:00:00Z",
}));
const choices: EssentialExpenseSelection[] = [
  { entryId: "expense-a", classification: "essential" },
  { entryId: "expense-b", classification: "not-essential" },
];
const asOwner = <T>(operation: () => T) => runWithDataOwner(owner, operation);
function fixture({
  current = true,
  saved,
}: { current?: boolean; saved?: Existing } = {}) {
  let currentSaved = saved;
  type Historical = {
    entryId: string;
    recurrenceId: string;
    createdAt: string;
    updatedAt: string;
  };
  let historical: Historical[] = [];
  const banks = [
    {
      account,
      current,
      statementId: "file",
      entryIds: entries.map(({ id }) => id),
    },
  ];
  const queries: ReturnType<PgDialect["sqlToQuery"]>[] = [];
  const execute = vi.fn(async (query: SQL) => {
    const compiled = dbDialect.sqlToQuery(query);
    queries.push(compiled);
    if (compiled.sql.includes(' as "statementId"')) return { rows: banks };
    if (compiled.sql.includes(' as "paidOn"')) return { rows: entries };
    if (compiled.sql.includes('from "financial_entry_relations"'))
      return { rows: [] };
    if (compiled.sql.includes(' as "recurrenceId"'))
      return { rows: historical };
    throw new Error("Unexpected synthetic SQL");
  });
  const readWhere = vi.fn(async (_condition: SQL) =>
    currentSaved ? [currentSaved] : [],
  );
  const upsert = vi.fn().mockResolvedValue(undefined);
  const values = vi.fn(() => ({ onConflictDoUpdate: upsert }));
  const select = vi.fn(() => ({ from: () => ({ where: readWhere }) }));
  const insert = vi.fn(() => ({ values }));
  const tx = { execute, select, insert };
  mocks.transaction.mockImplementation(
    (operation: (database: DbRead) => unknown) =>
      operation(tx as unknown as DbRead),
  );
  return {
    tx,
    db: tx as unknown as DbRead,
    historical: (rows: Historical[]) => {
      historical = rows;
    },
    execute,
    readWhere,
    queries,
    insert,
    values,
    upsert,
    save: (next: Existing) => {
      currentSaved = next;
    },
  };
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.scope.mockResolvedValue(scope);
});

it("blocks dates before SQL and refuses to promote absent or reported scope", async () => {
  const { db, execute } = fixture();
  await expect(
    loadConfirmedPaidEssentialMonth(db, owner, "2026-12", today),
  ).resolves.toBeNull();
  expect(mocks.scope).not.toHaveBeenCalled();
  for (const declaration of [
    { state: "absent" },
    { state: "stale" },
    { state: "saved", outsideSources: "reported" },
  ] as const) {
    mocks.scope.mockResolvedValueOnce({ ...scope, declaration });
    await expect(
      asOwner(() => getPaidEssentialReview(month)),
    ).resolves.toMatchObject({
      status: "blocked",
      reason: expect.stringMatching(/fontes/),
    });
  }
  expect(execute).not.toHaveBeenCalled();
});

it("requires current, identified bank evidence and performs no write if blocked", async () => {
  const { insert, db } = fixture({ current: false });
  await expect(
    asOwner(() => confirmPaidEssentialReview(month, "a".repeat(64), choices)),
  ).resolves.toMatchObject({ status: "blocked" });
  expect(insert).not.toHaveBeenCalled();
  mocks.scope.mockResolvedValueOnce({
    ...scope,
    sources: [{ kind: "ACCOUNT", label: null, status: "unidentified" }],
  });
  await expect(
    loadConfirmedPaidEssentialMonth(db, owner, month, today),
  ).resolves.toBeNull();
});

it("locks by owner/month, binds all evidence queries, and saves only sorted metadata", async () => {
  const { tx, queries, readWhere, insert, values, upsert } = fixture();
  const review = await asOwner(() => getPaidEssentialReview(month));
  expect(review).toMatchObject({
    status: "reviewable",
    confirmed: false,
    choices: [],
  });
  expect(mocks.writeLock).toHaveBeenCalledWith(tx, owner);
  expect(mocks.monthLocks).toHaveBeenCalledWith(tx, owner, [month]);
  expect(mocks.writeLock.mock.invocationCallOrder[0]).toBeLessThan(
    mocks.monthLocks.mock.invocationCallOrder[0],
  );
  expect(mocks.monthLocks.mock.invocationCallOrder[0]).toBeLessThan(
    mocks.scope.mock.invocationCallOrder[0],
  );
  expect(queries).toHaveLength(3);
  for (const query of queries) {
    expect(query.params).toEqual(
      expect.arrayContaining([owner, "2026-11-01", "2026-11-30"]),
    );
    expect(query.sql).toContain('"userId"');
  }
  expect(dbDialect.sqlToQuery(readWhere.mock.calls[0][0]).params).toEqual([
    owner,
    month,
  ]);
  if (review.status !== "reviewable") throw Error(review.reason);
  await expect(
    asOwner(() => confirmPaidEssentialReview(month, "0".repeat(64), choices)),
  ).resolves.toBeNull();
  await expect(
    asOwner(() =>
      confirmPaidEssentialReview(month, review.revision, [
        choices[0],
        choices[0],
      ]),
    ),
  ).resolves.toBeNull();
  expect(insert).not.toHaveBeenCalled();
  await expect(
    asOwner(() =>
      confirmPaidEssentialReview(
        month,
        review.revision,
        [...choices].reverse(),
      ),
    ),
  ).resolves.toMatchObject({ confirmed: true, choices });
  expect(insert).toHaveBeenCalledExactlyOnceWith(financialPaidEssentialReviews);
  expect(values).toHaveBeenCalledExactlyOnceWith({
    userId: owner,
    month,
    evidenceRevision: review.revision,
    choices,
  });
  const args = upsert.mock.calls[0][0];
  expect(dbDialect.sqlToQuery(args.setWhere).sql).toContain(
    'is distinct from excluded."evidenceRevision"',
  );
});

it("accepts only complete saved choices for the same revision and never awards zero essentials", async () => {
  const { db, save } = fixture({ saved: { revision: "old", choices } });
  const review = await asOwner(() => getPaidEssentialReview(month));
  if (review.status !== "reviewable") throw Error(review.reason);
  expect(review).toMatchObject({ confirmed: false, choices: [] });
  await expect(
    loadConfirmedPaidEssentialMonth(db, owner, month, today),
  ).resolves.toBeNull();
  save({ revision: review.revision, choices: [choices[0]] });
  await expect(
    loadConfirmedPaidEssentialMonth(db, owner, month, today),
  ).resolves.toBeNull();
  save({
    revision: review.revision,
    choices: choices.map(({ entryId }) => ({
      entryId,
      classification: "not-essential",
    })),
  });
  await expect(
    loadConfirmedPaidEssentialMonth(db, owner, month, today),
  ).resolves.toBeNull();
  save({ revision: review.revision, choices });
  const verified = await loadConfirmedPaidEssentialMonth(
    db,
    owner,
    month,
    today,
  );
  expect(verified).toMatchObject({
    amountCents: 3500n,
    revision: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
  expect(verified?.revision).not.toBe(review.revision);
});

it("falls back only when all remaining paid rows have historical owner-bound essential recurrence evidence", async () => {
  const { db, historical, queries, insert, save } = fixture();
  const review = await asOwner(() => getPaidEssentialReview(month));
  if (review.status !== "reviewable") throw Error(review.reason);
  const rows = entries.map(({ id }) => ({
    entryId: id,
    recurrenceId: "owned-historical-recurrence",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-02-01T00:00:00Z",
  }));
  const load = () => loadConfirmedPaidEssentialMonth(db, owner, month, today);
  historical(rows.slice(0, 1));
  await expect(load()).resolves.toBeNull();
  const sql = queries.find((query) =>
    query.sql.includes(' as "recurrenceId"'),
  )!;
  expect(sql.params).toEqual(
    expect.arrayContaining([owner, ...entries.map(({ id }) => id)]),
  );
  expect(sql.sql).toContain('r."userId" = "financial_entries"."userId"');
  expect(sql.sql).toContain("r.essential is true");
  expect(sql.sql.match(/America\/Sao_Paulo/g)).toHaveLength(2);
  expect(sql.sql.match(/<= "financial_entries"."actualDate"/g)).toHaveLength(2);
  historical(
    rows.map((row, index) =>
      index === 1 ? { ...row, entryId: "unrelated" } : row,
    ),
  );
  await expect(load()).resolves.toBeNull();
  historical(rows);
  const first = await load();
  expect(first).toMatchObject({
    amountCents: 5010n,
    revision: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
  historical(
    rows.map((row) => ({ ...row, updatedAt: "2026-03-01T00:00:00Z" })),
  );
  expect((await load())?.revision).not.toBe(first?.revision);
  save({ revision: review.revision, choices });
  expect(await load()).toMatchObject({ amountCents: 3500n });
  expect(insert).not.toHaveBeenCalled();
});

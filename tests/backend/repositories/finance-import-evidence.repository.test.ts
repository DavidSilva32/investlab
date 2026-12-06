import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ database: vi.fn(), scope: vi.fn() }));
vi.mock("@/infrastructure/database/client", () => ({
  getDatabaseClient: mocks.database,
}));
vi.mock("@/infrastructure/auth/data-owner-context", () => ({
  requireDataOwnerId: mocks.scope,
}));

import { loadFinanceImportEvidence } from "@/backend/repositories/finance-import-evidence.repository";

function connect(fake: unknown[][]) {
  const dialect = new PgDialect();
  const queries: { sql: string; params: unknown[] }[] = [];
  const select = vi.fn(() => {
    const chain = {
      from: vi.fn(() => chain),
      innerJoin: vi.fn(() => chain),
      where: vi.fn((query) => {
        queries.push(dialect.sqlToQuery(query));
        return chain;
      }),
      orderBy: vi.fn(() => chain),
      limit: vi.fn(() => Promise.resolve(fake.shift())),
      getSQL: vi.fn(() => chain.query),
      query: undefined as
        | ReturnType<Parameters<PgDialect["sqlToQuery"]>[0]["getSQL"]>
        | undefined,
    };
    chain.where.mockImplementation((query) => {
      queries.push(dialect.sqlToQuery(query));
      chain.query = query;
      return chain;
    });
    return chain;
  });
  mocks.scope.mockReturnValue("titular-teste");
  mocks.database.mockReturnValue({ select });
  return queries;
}

describe("confirmações do mês", () => {
  it("limits source date evidence and every join to the current owner", async () => {
    const queries = connect([
      [{ confirmedAt: new Date("2026-11-22T12:30:00Z") }],
      [{ confirmedAt: new Date("2026-11-23T12:30:00Z") }],
    ]);
    await expect(
      loadFinanceImportEvidence("2026-11", "2026-12"),
    ).resolves.toEqual({
      bank: "2026-11-22T12:30:00.000Z",
      b3: "2026-11-23T12:30:00.000Z",
    });
    expect(queries[0].sql).toContain(
      '"financial_entries"."createdAt" = "financial_statement_import_rows"."createdAt"',
    );
    expect(queries[0].sql).toContain(
      '"financial_entries"."actualDate" >= "financial_statement_imports"."coverageStart"',
    );
    expect(queries[0].sql).toContain(
      '"financial_entries"."actualDate" <= "financial_statement_imports"."coverageEnd"',
    );
    expect(queries[0].params).toEqual([
      "titular-teste",
      "titular-teste",
      "titular-teste",
      "ACCOUNT",
      "ACCOUNT",
      "2026-11-01",
      "2026-12-01",
    ]);
    expect(
      queries
        .slice(1, 5)
        .every(
          (query) =>
            query.params.includes("titular-teste") &&
            query.params.includes("2026-12-01"),
        ),
    ).toBe(true);
    expect(queries.at(-1)?.params).toEqual(
      expect.arrayContaining(["B3", "CONFIRMED", "RECEIVED"]),
    );
  });

  it("returns no confirmation when the persisted rows do not establish the month", async () => {
    connect([[], []]);
    await expect(
      loadFinanceImportEvidence("2026-11", "2026-12"),
    ).resolves.toEqual({ bank: null, b3: null });
  });
});

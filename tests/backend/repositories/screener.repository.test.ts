import { beforeEach, describe, expect, it, vi } from "vitest";
import { type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import {
  screenerFinancialFacts,
  screenerIngestionRuns,
  screenerIssuers,
  screenerMarketRefreshRuns,
  screenerMarketSnapshots,
  screenerMarketSnapshotQuotes,
  screenerSecurities,
  cvmShareClassReconciliations,
} from "@/infrastructure/database/schema";

const mocks = vi.hoisted(() => ({ getDatabaseClient: vi.fn() }));
vi.mock("@/infrastructure/database/client", () => ({
  getDatabaseClient: mocks.getDatabaseClient,
}));

import { ScreenerRepository } from "@/backend/repositories/screener.repository";

function setup(results: Map<unknown, unknown[]>, marketSuccess?: unknown[]) {
  const predicates = new Map<unknown, unknown>();
  const orderings = new Map<unknown, unknown>();
  const database = {
    select: vi.fn((fields?: Record<string, unknown>) => {
      let table: unknown;
      const builder = {
        from(value: unknown) {
          table = value;
          return builder;
        },
        where(condition: unknown) {
          predicates.set(table, condition);
          return builder;
        },
        limit() {
          return builder;
        },
        orderBy(condition: unknown) {
          orderings.set(table, condition);
          return builder;
        },
        then(
          resolve: (value: unknown[]) => unknown,
          reject: (error: unknown) => unknown,
        ) {
          return Promise.resolve(
            fields?.lastSuccessfulCompletedAt
              ? (marketSuccess ?? [])
              : (results.get(table) ?? []),
          ).then(resolve, reject);
        },
      };
      return builder;
    }),
  };
  mocks.getDatabaseClient.mockReturnValue(database);
  return { database, predicates, orderings };
}

const sqlFor = (expression: unknown) =>
  new PgDialect().sqlToQuery(expression as SQL);

describe("ScreenerRepository", () => {
  beforeEach(() => mocks.getDatabaseClient.mockReset());

  it("returns only current issuer and ticker metadata for comparison", async () => {
    const expected = [
      {
        ticker: "PETR4",
        subType: "stock",
        cnpj: "33000167000101",
        sector: "Petróleo e Gás",
      },
      {
        ticker: "SANB11",
        subType: "unit",
        cnpj: "90400888000142",
        sector: "Bancos",
      },
    ];
    let whereCondition: unknown;
    const query = {
      from: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(),
      where: vi.fn((condition: unknown) => {
        whereCondition = condition;
        return Promise.resolve(expected);
      }),
    };
    const select = vi.fn(() => query);
    mocks.getDatabaseClient.mockReturnValue({ select });

    await expect(
      new ScreenerRepository().getComparisonMetadata(["PETR4", "SANB11"]),
    ).resolves.toBe(expected);
    expect(query.innerJoin).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
    );
    expect(select).toHaveBeenCalledWith(
      expect.objectContaining({ subType: screenerSecurities.subType }),
    );
    expect(query.where).toHaveBeenCalledOnce();
    expect(sqlFor(whereCondition).params).toEqual(
      expect.arrayContaining(["PETR4", "SANB11", "stock", "unit", true]),
    );
  });

  it("does not query the screener database for an empty comparison selection", async () => {
    await expect(
      new ScreenerRepository().getComparisonMetadata([]),
    ).resolves.toEqual([]);
    expect(mocks.getDatabaseClient).not.toHaveBeenCalled();
  });

  it("loads only quote evidence joined to the exact active ticker and validated issuer snapshot", async () => {
    const expected = {
      ticker: "PETR4",
      returnedTicker: "PETR4",
      issuerCnpj: "33000167000101",
      companyName: "Petrobras",
      price: "31.25",
      marketCap: "300000000000.00",
      quoteObservedAt: new Date("2026-10-01T15:00:00.000Z"),
      snapshotMarketCap: "300000000000.00",
      snapshotObservedAt: new Date("2026-10-01T15:00:00.000Z"),
      snapshotQuoteObservedAt: new Date("2026-10-01T15:00:00.000Z"),
    };
    const builder = {
      from: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue([expected]),
    };
    mocks.getDatabaseClient.mockReturnValue({
      select: vi.fn(() => builder),
    });

    await expect(
      new ScreenerRepository().getValidatedAnalysisQuote("PETR4"),
    ).resolves.toEqual(expected);

    expect(builder.from).toHaveBeenCalledWith(screenerMarketSnapshotQuotes);
    expect(builder.innerJoin).toHaveBeenCalledTimes(3);
    expect(builder.where).toHaveBeenCalledOnce();
    expect(builder.limit).toHaveBeenCalledWith(1);
    const sql = sqlFor(builder.where.mock.calls[0]![0]);
    expect(sql.params).toEqual(
      expect.arrayContaining(["PETR4", "VALIDATED", true, "0"]),
    );
    expect(sql.sql).toContain('"price" >');
    expect(sql.sql).toContain('"marketCap" >');
    expect(sql.sql).toContain('"quoteObservedAt" =');
    expect(sql.sql).toContain('"quoteObservedAt" >=');
    expect(sql.sql).toContain('"quoteObservedAt" <=');
    expect(builder.innerJoin.mock.calls.map(([table]) => table)).toEqual(
      expect.arrayContaining([
        screenerMarketSnapshots,
        screenerSecurities,
        screenerIssuers,
      ]),
    );
  });

  it("keeps a recent older quote eligible when a newer observation is future-dated", async () => {
    const now = Date.now();
    const futureQuoteObservedAt = new Date(now + 60_000);
    const olderObservedAt = new Date(now - 3 * 24 * 60 * 60 * 1000);
    const olderQuote = {
      ticker: "PETR4",
      returnedTicker: "PETR4",
      issuerCnpj: "33000167000101",
      companyName: "Petrobras",
      price: "31.25",
      marketCap: "300000000000.00",
      quoteObservedAt: olderObservedAt,
      snapshotMarketCap: "300000000000.00",
      snapshotObservedAt: olderObservedAt,
      snapshotQuoteObservedAt: olderObservedAt,
    };
    const builder = {
      from: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue([olderQuote]),
    };
    mocks.getDatabaseClient.mockReturnValue({ select: vi.fn(() => builder) });

    await expect(
      new ScreenerRepository().getValidatedAnalysisQuote("PETR4"),
    ).resolves.toEqual(olderQuote);

    const sql = sqlFor(builder.where.mock.calls[0]![0]);
    const dateParameters = sql.params.flatMap((parameter) => {
      const timestamp =
        parameter instanceof Date
          ? parameter.getTime()
          : typeof parameter === "string"
            ? Date.parse(parameter)
            : Number.NaN;
      return Number.isFinite(timestamp) && timestamp > Date.UTC(2020, 0, 1)
        ? [timestamp]
        : [];
    });
    const upperTimeBounds = dateParameters.filter(
      (timestamp) => timestamp >= now - 5_000 && timestamp <= now + 5_000,
    );
    const freshnessLowerBounds = dateParameters.filter(
      (timestamp) =>
        Math.abs(timestamp - (now - 7 * 24 * 60 * 60 * 1000)) <= 5_000,
    );
    expect(futureQuoteObservedAt.getTime()).toBeGreaterThan(now);
    expect(upperTimeBounds).toHaveLength(3);
    expect(freshnessLowerBounds).toHaveLength(3);
    expect(
      upperTimeBounds.every((bound) => bound < futureQuoteObservedAt.getTime()),
    ).toBe(true);
    expect(olderObservedAt.getTime()).toBeGreaterThan(freshnessLowerBounds[0]!);
    expect(olderObservedAt.getTime()).toBeLessThan(upperTimeBounds[0]!);
  });

  it("returns null when no positive-price validated quote exists", async () => {
    const builder = {
      from: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue([]),
    };
    mocks.getDatabaseClient.mockReturnValue({ select: vi.fn(() => builder) });

    await expect(
      new ScreenerRepository().getValidatedAnalysisQuote("PETR4"),
    ).resolves.toBeNull();
  });

  it("fails closed when a ticker has no persisted issuer context", async () => {
    const builder = {
      from: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue([]),
    };
    mocks.getDatabaseClient.mockReturnValue({ select: vi.fn(() => builder) });
    await expect(
      new ScreenerRepository().getStockValuationContext("TEST3"),
    ).resolves.toEqual({ sector: "unknown", shareGateComplete: false });
  });

  it("resolves sector from CVM rows and keeps the share gate closed without an effective date", async () => {
    const rows = [
      [{ cnpj: "12345678000195", sector: "Petróleo e Gás" }],
      [
        {
          tickerClassStatus: "COMPLETE",
          unitCompositionStatus: "COMPLETE",
          crossSourceAlignmentStatus: "COMPLETE",
          effectiveDateStatus: "COMPLETE",
          eventHistoryStatus: "COMPLETE",
          reconciledAt: new Date("2026-09-28T00:00:00Z"),
        },
      ],
    ];
    let queryIndex = 0;
    const builder = {
      from: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      limit: vi
        .fn()
        .mockImplementation(() => Promise.resolve(rows[queryIndex++])),
    };
    mocks.getDatabaseClient.mockReturnValue({ select: vi.fn(() => builder) });
    await expect(
      new ScreenerRepository().getStockValuationContext("test3"),
    ).resolves.toEqual({ sector: "non_financial", shareGateComplete: false });
    expect(builder.innerJoin).toHaveBeenCalled();
    expect(builder.orderBy).toHaveBeenCalled();
    expect(cvmShareClassReconciliations.ticker).toBeDefined();
  });

  it("keeps the per-share gate closed when persisted reconciliation is incomplete", async () => {
    const rows = [
      [{ cnpj: "12345678000195", sector: "Bancos" }],
      [
        {
          tickerClassStatus: "AMBIGUOUS",
          unitCompositionStatus: "UNAVAILABLE",
          crossSourceAlignmentStatus: "UNAVAILABLE",
          effectiveDateStatus: "UNAVAILABLE",
          eventHistoryStatus: "UNAVAILABLE",
          reconciledAt: new Date("2026-09-28T00:00:00Z"),
        },
      ],
    ];
    let queryIndex = 0;
    const builder = {
      from: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      limit: vi
        .fn()
        .mockImplementation(() => Promise.resolve(rows[queryIndex++])),
    };
    mocks.getDatabaseClient.mockReturnValue({ select: vi.fn(() => builder) });
    await expect(
      new ScreenerRepository().getStockValuationContext("TEST3"),
    ).resolves.toEqual({ sector: "financial", shareGateComplete: false });
  });

  it("reports whether any ingestion run completed successfully", async () => {
    const makeDatabase = (rows: unknown[]) => ({
      select: vi.fn(() => ({
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue(rows),
      })),
    });
    mocks.getDatabaseClient.mockReturnValue(makeDatabase([{ id: "run-1" }]));
    await expect(new ScreenerRepository().hasSuccessfulSync()).resolves.toBe(
      true,
    );
    mocks.getDatabaseClient.mockReturnValue(makeDatabase([]));
    await expect(new ScreenerRepository().hasSuccessfulSync()).resolves.toBe(
      false,
    );
  });
  it("persists quote evidence atomically with its issuer snapshot and run provenance", async () => {
    const runReturning = vi.fn().mockResolvedValue([{ id: "market-run" }]);
    const snapshotReturning = vi.fn().mockResolvedValue([{ id: "snapshot-1" }]);
    const insertValues = vi
      .fn()
      .mockReturnValueOnce({ returning: runReturning })
      .mockReturnValueOnce({ returning: snapshotReturning })
      .mockResolvedValueOnce(undefined);
    const where = vi.fn().mockResolvedValue(undefined);
    const set = vi.fn().mockReturnValue({ where });
    const transactionClient = {
      insert: vi.fn(() => ({ values: insertValues })),
      update: vi.fn(() => ({ set })),
    };
    const database = {
      transaction: vi.fn(
        (operation: (client: typeof transactionClient) => Promise<unknown>) =>
          operation(transactionClient),
      ),
      update: vi.fn(() => ({ set })),
    };
    mocks.getDatabaseClient.mockReturnValue(database);
    const repository = new ScreenerRepository();
    const startedAt = new Date("2026-09-24T22:00:00Z");
    const quoteTime = new Date("2026-09-24T21:31:30Z");
    await expect(repository.startMarketRefreshRun(startedAt)).resolves.toBe(
      "market-run",
    );
    await repository.saveMarketSnapshot({
      issuerCnpj: "111",
      observedAt: startedAt,
      quoteObservedAt: quoteTime,
      marketCap: 1000,
      price: 49.26,
      sourceTicker: "PETR3",
      classSemanticsValidated: true,
      marketRefreshRunId: "market-run",
      quoteEvidence: [
        {
          requestedTicker: "PETR3",
          returnedTicker: "PETR3",
          price: 54.12,
          marketCap: 1000,
          quoteObservedAt: quoteTime,
          validationResult: "VALIDATED",
        },
        {
          requestedTicker: "PETR4",
          returnedTicker: "PETR4",
          price: 49.26,
          marketCap: 1000,
          quoteObservedAt: quoteTime,
          validationResult: "VALIDATED",
        },
      ],
    });
    expect(database.transaction).toHaveBeenCalledTimes(2);
    expect(insertValues).toHaveBeenNthCalledWith(1, { startedAt });
    expect(insertValues).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        issuerCnpj: "111",
        marketCap: "1000",
        price: "49.26",
        marketRefreshRunId: "market-run",
      }),
    );
    expect(insertValues).toHaveBeenNthCalledWith(3, [
      {
        requestedTicker: "PETR3",
        returnedTicker: "PETR3",
        price: "54.12",
        marketCap: "1000",
        quoteObservedAt: quoteTime,
        validationResult: "VALIDATED",
        snapshotId: "snapshot-1",
      },
      {
        requestedTicker: "PETR4",
        returnedTicker: "PETR4",
        price: "49.26",
        marketCap: "1000",
        quoteObservedAt: quoteTime,
        validationResult: "VALIDATED",
        snapshotId: "snapshot-1",
      },
    ]);
    await repository.completeMarketRefreshRun({
      id: "market-run",
      completedAt: startedAt,
      attemptedIssuers: 1,
      updatedIssuers: 1,
      unavailableIssuers: 0,
      skippedFreshIssuers: 0,
      status: "COMPLETED",
    });
    expect(database.update).toHaveBeenCalledOnce();
  });

  it("returns a null lease when the insert does not return a run row", async () => {
    const transactionClient = {
      update: vi.fn(() => ({ set: vi.fn(() => ({ where: vi.fn() })) })),
      insert: vi.fn(() => ({
        values: vi.fn(() => ({ returning: vi.fn().mockResolvedValue([]) })),
      })),
    };
    mocks.getDatabaseClient.mockReturnValue({
      transaction: (
        operation: (client: typeof transactionClient) => Promise<unknown>,
      ) => operation(transactionClient),
    });

    await expect(
      new ScreenerRepository().startMarketRefreshRun(
        new Date("2026-09-24T22:00:00Z"),
      ),
    ).resolves.toBeNull();
  });

  it("stores null quote values as nulls in the evidence rows", async () => {
    const values = vi
      .fn()
      .mockReturnValueOnce({
        returning: vi.fn().mockResolvedValue([{ id: "snapshot-1" }]),
      })
      .mockResolvedValueOnce(undefined);
    const transactionClient = {
      insert: vi.fn(() => ({ values })),
    };
    const database = {
      transaction: vi.fn(
        (operation: (client: typeof transactionClient) => Promise<unknown>) =>
          operation(transactionClient),
      ),
    };
    mocks.getDatabaseClient.mockReturnValue(database);

    await expect(
      new ScreenerRepository().saveMarketSnapshot({
        issuerCnpj: "111",
        observedAt: new Date("2026-09-24T22:00:00Z"),
        quoteObservedAt: null,
        marketCap: null,
        price: null,
        sourceTicker: "PETR3",
        classSemanticsValidated: false,
        marketRefreshRunId: "market-run",
        quoteEvidence: [
          {
            requestedTicker: "PETR3",
            returnedTicker: "PETR3",
            price: null,
            marketCap: null,
            quoteObservedAt: null,
            validationResult: "MARKET_CAP_MISSING",
          },
        ],
      }),
    ).resolves.toBeUndefined();
    expect(values).toHaveBeenNthCalledWith(2, [
      expect.objectContaining({
        price: null,
        marketCap: null,
        snapshotId: "snapshot-1",
      }),
    ]);
  });
  it("propagates non-conflict errors when acquiring the refresh lease", async () => {
    const databaseError = { code: "08006", message: "database unavailable" };
    const insert = vi.fn(() => ({
      values: vi.fn(() => ({
        returning: vi.fn().mockRejectedValue(databaseError),
      })),
    }));
    const transactionClient = {
      update: vi.fn(() => ({ set: vi.fn(() => ({ where: vi.fn() })) })),
      insert,
    };
    mocks.getDatabaseClient.mockReturnValue({
      transaction: (
        operation: (client: typeof transactionClient) => Promise<unknown>,
      ) => operation(transactionClient),
    });

    await expect(
      new ScreenerRepository().startMarketRefreshRun(
        new Date("2026-09-24T22:00:00Z"),
      ),
    ).rejects.toBe(databaseError);
  });

  it("propagates a missing snapshot insert result instead of persisting evidence", async () => {
    const values = vi.fn(() => ({
      returning: vi.fn().mockResolvedValue([]),
    }));
    const transactionClient = {
      insert: vi.fn(() => ({ values })),
    };
    const database = {
      transaction: vi.fn(
        (operation: (client: typeof transactionClient) => Promise<unknown>) =>
          operation(transactionClient),
      ),
    };
    mocks.getDatabaseClient.mockReturnValue(database);

    await expect(
      new ScreenerRepository().saveMarketSnapshot({
        issuerCnpj: "111",
        observedAt: new Date("2026-09-24T22:00:00Z"),
        quoteObservedAt: null,
        marketCap: null,
        price: null,
        sourceTicker: "PETR3",
        classSemanticsValidated: false,
        marketRefreshRunId: "market-run",
        quoteEvidence: [],
      }),
    ).rejects.toThrow("Market snapshot was not saved");
    expect(database.transaction).toHaveBeenCalledOnce();
    expect(values).toHaveBeenCalledOnce();
  });

  it("does not insert quote evidence when a saved snapshot has no quote rows", async () => {
    const values = vi.fn().mockReturnValueOnce({
      returning: vi.fn().mockResolvedValue([{ id: "snapshot-1" }]),
    });
    const transactionClient = {
      insert: vi.fn(() => ({ values })),
    };
    const database = {
      transaction: vi.fn(
        (operation: (client: typeof transactionClient) => Promise<unknown>) =>
          operation(transactionClient),
      ),
    };
    mocks.getDatabaseClient.mockReturnValue(database);

    await expect(
      new ScreenerRepository().saveMarketSnapshot({
        issuerCnpj: "111",
        observedAt: new Date("2026-09-24T22:00:00Z"),
        quoteObservedAt: null,
        marketCap: null,
        price: null,
        sourceTicker: "PETR3",
        classSemanticsValidated: false,
        marketRefreshRunId: "market-run",
        quoteEvidence: [],
      }),
    ).resolves.toBeUndefined();
    expect(transactionClient.insert).toHaveBeenCalledOnce();
    expect(values).toHaveBeenCalledOnce();
  });
  it("recovers expired market leases and declines a concurrent run", async () => {
    const startedAt = new Date("2026-09-24T22:00:00Z");
    const where = vi.fn().mockResolvedValue(undefined);
    const set = vi.fn().mockReturnValue({ where });
    const insert = vi.fn(() => ({
      values: vi.fn(() => ({
        returning: vi.fn().mockRejectedValue({ code: "23505" }),
      })),
    }));
    const transactionClient = { update: vi.fn(() => ({ set })), insert };
    mocks.getDatabaseClient.mockReturnValue({
      transaction: (
        operation: (client: typeof transactionClient) => Promise<unknown>,
      ) => operation(transactionClient),
    });
    await expect(
      new ScreenerRepository().startMarketRefreshRun(startedAt),
    ).resolves.toBeNull();
    expect(set).toHaveBeenCalledWith({
      status: "PARTIAL",
      completedAt: startedAt,
    });
  });
  it("avoids follow-up reads when no quantitatively eligible issuers exist", async () => {
    const { database } = setup(new Map([[screenerIssuers, []]]));
    await expect(new ScreenerRepository().getUniverse()).resolves.toEqual([]);
    expect(database.select).toHaveBeenCalledOnce();
  });

  it("groups persisted stock classes, consolidated facts and the newest class-safe snapshot by issuer", async () => {
    const issuerA = {
      cnpj: "111",
      cvmCode: "1",
      name: "Issuer A",
      sector: "Industrial",
    };
    const issuerB = {
      cnpj: "222",
      cvmCode: "2",
      name: "Issuer B",
      sector: "Bancos",
    };
    const data = new Map<unknown, unknown[]>([
      [screenerIssuers, [issuerA, issuerB]],
      [
        screenerSecurities,
        [
          { issuerCnpj: "111", ticker: "AAA3", name: "Class A" },
          { issuerCnpj: "222", ticker: "BBB3", name: "Class B" },
          { issuerCnpj: "missing", ticker: "NOPE3", name: "Unmatched" },
        ],
      ],
      [
        screenerFinancialFacts,
        [
          {
            issuerCnpj: "111",
            accountCode: "3.11",
            value: "20",
            referenceDate: "2025-12-31",
            documentType: "DFP",
            statementScope: "CONSOLIDATED",
            exerciseOrder: "ULTIMO",
            version: 2,
          },
          {
            issuerCnpj: "missing",
            accountCode: "3.11",
            value: "99",
            referenceDate: "2025-12-31",
            documentType: "DFP",
            statementScope: "CONSOLIDATED",
            exerciseOrder: "ULTIMO",
            version: 2,
          },
        ],
      ],
      [
        screenerMarketSnapshots,
        [
          {
            issuerCnpj: "111",
            marketCap: "500",
            observedAt: new Date("2026-09-24T00:00:00Z"),
            classSemanticsValidated: true,
          },
          {
            issuerCnpj: "111",
            marketCap: "400",
            observedAt: new Date("2026-09-23T00:00:00Z"),
            classSemanticsValidated: true,
          },
          {
            issuerCnpj: "missing",
            marketCap: "900",
            observedAt: new Date(),
            classSemanticsValidated: true,
          },
        ],
      ],
    ]);
    const { predicates, orderings } = setup(data);
    const result = await new ScreenerRepository().getUniverse();
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      ...issuerA,
      securities: [{ ticker: "AAA3", name: "Class A" }],
      facts: [
        { issuerCnpj: "111", accountCode: "3.11", value: "20", version: 2 },
      ],
      marketSnapshot: { marketCap: "500", classSemanticsValidated: true },
    });
    expect(result[1]).toMatchObject({
      ...issuerB,
      securities: [{ ticker: "BBB3", name: "Class B" }],
      facts: [],
      marketSnapshot: null,
    });

    const securitySql = sqlFor(predicates.get(screenerSecurities));
    expect(securitySql.sql).toContain('"subType" =');
    expect(securitySql.sql).toContain('"isActive" =');
    expect(securitySql.sql).toContain('"baseTicker" is null');
    expect(securitySql.params).toContain("stock");
    expect(securitySql.params).not.toContain("unit");
    expect(securitySql.params).toContain(true);
    const factSql = sqlFor(predicates.get(screenerFinancialFacts));
    expect(factSql.params).toEqual(
      expect.arrayContaining([
        "3.01",
        "3.11",
        "2.03",
        "DFP",
        "CONSOLIDATED",
        "ULTIMO",
      ]),
    );
    expect(factSql.sql).toContain('"referenceDate" >=');
    expect(predicates.has(screenerIssuers)).toBe(false);
    expect(factSql.params).toContain("111");
    expect(factSql.params).toContain("222");
    const snapshotSql = sqlFor(predicates.get(screenerMarketSnapshots));
    expect(snapshotSql.params).toEqual(expect.arrayContaining(["111", "222"]));
    expect(sqlFor(orderings.get(screenerMarketSnapshots)).sql).toContain(
      '"observedAt" desc',
    );
  });

  it("returns latest quote and refresh history, or nulls when no market data exists", async () => {
    const run = {
      status: "PARTIAL",
      startedAt: new Date("2026-09-24T10:00:00Z"),
      completedAt: null,
      attemptedIssuers: 4,
      updatedIssuers: 2,
      unavailableIssuers: 2,
      skippedFreshIssuers: 0,
    };
    const quote = {
      quoteObservedAt: new Date("2026-09-24T09:55:00Z"),
      sourceTicker: "AAA3",
    };
    const lastSuccessfulCompletedAt = new Date("2026-09-22T10:02:30Z");
    const { orderings, predicates } = setup(
      new Map<unknown, unknown[]>([
        [screenerMarketRefreshRuns, [run]],
        [screenerMarketSnapshots, [quote]],
      ]),
      [{ lastSuccessfulCompletedAt }],
    );
    await expect(
      new ScreenerRepository().getMarketDataStatus(),
    ).resolves.toEqual({
      latestRun: run,
      latestQuote: quote,
      lastSuccessfulCompletedAt,
    });
    const success = sqlFor(predicates.get(screenerMarketRefreshRuns));
    expect(success.params).toEqual(["COMPLETED", 0]);
    expect(success.sql).toContain('"updatedIssuers" >');
    expect(success.sql).toContain('"completedAt" is not null');
    expect(sqlFor(orderings.get(screenerMarketRefreshRuns)).sql).toContain(
      '"completedAt" desc',
    );
    expect(orderings.size).toBe(2);

    setup(new Map());
    await expect(
      new ScreenerRepository().getMarketDataStatus(),
    ).resolves.toEqual({
      latestRun: null,
      latestQuote: null,
      lastSuccessfulCompletedAt: null,
    });
  });
});

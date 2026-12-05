import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const database = vi.hoisted(() => ({
  select: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
  transaction: vi.fn(),
}));
vi.mock("@/infrastructure/database/client", () => ({
  getDatabaseClient: () => database,
}));

import type { FundamentalPeriod } from "@/backend/providers/fundamentals.provider";
import { StockFundamentalsRepository } from "@/backend/repositories/stock-fundamentals.repository";

const period: FundamentalPeriod = {
  referenceDate: "2025-12-31",
  periodStart: "2025-01-01",
  periodEnd: "2025-12-31",
  filingReferenceDate: "2025-12-31",
  exerciseOrder: "last",
  periodBasis: "annual",
  revenueVersion: "1",
  revenueAccountLabel: "Receitas de venda de bens e serviços",
  netIncomeVersion: "1",
  netIncomeAccount: "3.11",
  netIncomeConcept: "consolidated_net_income",
  parentNetIncomeVersion: "1",
  parentNetIncomeAccount: "3.11.01",
  parentNetIncomeConcept: "parent_attributable_net_income",
  nonControllingNetIncomeVersion: "1",
  nonControllingNetIncomeAccount: "3.11.02",
  nonControllingNetIncomeConcept: "non_controlling_net_income",
  equityVersion: "1",
  equityAccount: "2.03",
  equityConcept: "consolidated_equity",
  nonControllingEquityVersion: "1",
  nonControllingEquityAccount: "2.03.09",
  nonControllingEquityConcept: "non_controlling_equity",
  periodType: "annual",
  sourceDocument: "DFP",
  revenue: "100",
  netIncome: "10",
  parentNetIncome: "9",
  nonControllingNetIncome: "1",
  equity: "50",
  nonControllingEquity: "5",
  assets: "80",
  liabilities: "30",
  cash: "20",
  debt: "15",
};

describe("StockFundamentalsRepository", () => {
  const repository = new StockFundamentalsRepository();

  beforeEach(() => vi.clearAllMocks());

  it("lists fundamentals for a ticker", async () => {
    const rows = [{ ticker: "PETR4", referenceDate: "2025-12-31" }];
    const orderBy = vi.fn().mockResolvedValue(rows);
    const where = vi.fn().mockReturnValue({ orderBy });
    const from = vi.fn().mockReturnValue({ where });
    database.select.mockReturnValue({ from });

    await expect(repository.listByTicker("PETR4")).resolves.toEqual(rows);
    expect(database.select).toHaveBeenCalledOnce();
    expect(where).toHaveBeenCalledOnce();
    expect(orderBy).toHaveBeenCalledOnce();
  });

  it("lists refresh work due for the weekly cache refresh", async () => {
    const rows = [
      { ticker: "PETR4", cnpj: "12345678000190", sourceVersion: "v1" },
    ];
    const limit = vi.fn().mockResolvedValue(rows);
    const orderBy = vi.fn().mockReturnValue({ limit });
    const where = vi.fn().mockReturnValue({ orderBy });
    const from = vi.fn().mockReturnValue({ where });
    database.select.mockReturnValue({ from });

    await expect(repository.listDueRefreshes("v1", 5)).resolves.toEqual(rows);
    expect(database.select).toHaveBeenCalledOnce();
    expect(where).toHaveBeenCalledOnce();
    expect(orderBy).toHaveBeenCalledOnce();
    expect(limit).toHaveBeenCalledWith(5);
  });

  it("keeps scheduled refreshes on the base revision except for the exact issuer override", async () => {
    const limit = vi.fn().mockResolvedValue([]);
    const orderBy = vi.fn().mockReturnValue({ limit });
    const where = vi.fn().mockReturnValue({ orderBy });
    const from = vi.fn().mockReturnValue({ where });
    database.select.mockReturnValue({ from });
    await repository.listDueRefreshes("v8", 5, [
      {
        ticker: "BBSE3",
        cnpj: "17344597000194",
        sourceVersion: "v8-dfp-bottom-line",
      },
      {
        ticker: "ITUB4",
        cnpj: "60872504000123",
        sourceVersion: "v8-dfp-bottom-line",
      },
    ]);

    const query = new PgDialect().sqlToQuery(where.mock.calls[0]![0]);
    expect(query.sql).toContain(
      '("stock_fundamental_refreshes"."ticker" <> $2 or "stock_fundamental_refreshes"."cnpj" <> $3) and ("stock_fundamental_refreshes"."ticker" <> $4 or "stock_fundamental_refreshes"."cnpj" <> $5)',
    );
    expect(query.sql).toContain(
      '("stock_fundamental_refreshes"."ticker" = $9 and "stock_fundamental_refreshes"."cnpj" = $10 and "stock_fundamental_refreshes"."sourceVersion" = $11)',
    );
    expect(query.params.slice(0, 11)).toEqual([
      "v8",
      "BBSE3",
      "17344597000194",
      "ITUB4",
      "60872504000123",
      "BBSE3",
      "17344597000194",
      "v8-dfp-bottom-line",
      "ITUB4",
      "60872504000123",
      "v8-dfp-bottom-line",
    ]);
    expect(limit).toHaveBeenCalledWith(5);
  });

  it("reports idle when a refresh lease does not exist", async () => {
    const limit = vi.fn().mockResolvedValue([]);
    const where = vi.fn().mockReturnValue({ limit });
    const from = vi.fn().mockReturnValue({ where });
    database.select.mockReturnValue({ from });

    await expect(
      repository.getRefresh("PETR4", "12345678000190", "v1"),
    ).resolves.toEqual({ status: "idle", retryAfter: null, errorCode: null });
  });

  it.each([
    ["expired running", { status: "RUNNING", activeLease: false }],
    ["retryable failure", { status: "FAILED", retryReady: true }],
    ["expired completion", { status: "COMPLETED", refreshDue: true }],
  ])("returns an idle state for %s", async (_label, row) => {
    const limit = vi.fn().mockResolvedValue([
      {
        retryAfter: null,
        errorCode: null,
        activeLease: false,
        retryReady: false,
        refreshDue: false,
        ...row,
      },
    ]);
    const where = vi.fn().mockReturnValue({ limit });
    const from = vi.fn().mockReturnValue({ where });
    database.select.mockReturnValue({ from });

    await expect(
      repository.getRefresh("PETR4", "12345678000190", "v1"),
    ).resolves.toEqual({ status: "idle", retryAfter: null, errorCode: null });
  });

  it("returns the active refresh status and safe retry metadata", async () => {
    const retryAfter = new Date("2026-10-20T15:00:00.000Z");
    const limit = vi.fn().mockResolvedValue([
      {
        status: "FAILED",
        retryAfter,
        errorCode: "PROVIDER_ERROR",
        activeLease: false,
        retryReady: false,
        refreshDue: false,
      },
    ]);
    const where = vi.fn().mockReturnValue({ limit });
    const from = vi.fn().mockReturnValue({ where });
    database.select.mockReturnValue({ from });

    await expect(
      repository.getRefresh("PETR4", "12345678000190", "v1"),
    ).resolves.toEqual({
      status: "failed",
      retryAfter: retryAfter.toISOString(),
      errorCode: "PROVIDER_ERROR",
    });
  });

  it("keeps a non-expired refresh lease in the running state", async () => {
    const limit = vi.fn().mockResolvedValue([
      {
        status: "RUNNING",
        retryAfter: null,
        errorCode: null,
        activeLease: true,
        retryReady: false,
        refreshDue: false,
      },
    ]);
    const where = vi.fn().mockReturnValue({ limit });
    const from = vi.fn().mockReturnValue({ where });
    database.select.mockReturnValue({ from });

    await expect(
      repository.getRefresh("PETR4", "12345678000190", "v1"),
    ).resolves.toMatchObject({ status: "running" });
  });

  it("returns a new fencing token only when the atomic claim succeeds", async () => {
    const returning = vi.fn().mockResolvedValue([{ leaseToken: "lease-1" }]);
    const onConflictDoUpdate = vi.fn().mockReturnValue({ returning });
    const values = vi.fn().mockReturnValue({ onConflictDoUpdate });
    database.insert.mockReturnValue({ values });

    await expect(
      repository.claimRefresh("PETR4", "12345678000190", "v1"),
    ).resolves.toBe("lease-1");
    expect(values).toHaveBeenCalledOnce();
    expect(onConflictDoUpdate).toHaveBeenCalledOnce();
  });

  it.each([
    ["admin", "15 minutes"],
    ["scheduled", "7 days"],
  ] as const)(
    "uses the %s interval without bypassing a running lease or failure cooldown",
    async (mode, interval) => {
      const returning = vi.fn().mockResolvedValue([]);
      const onConflictDoUpdate = vi.fn().mockReturnValue({ returning });
      const values = vi.fn().mockReturnValue({ onConflictDoUpdate });
      database.insert.mockReturnValue({ values });

      await expect(
        repository.claimRefresh("PETR4", "12345678000190", "v1", mode),
      ).resolves.toBeNull();

      const { sql, params } = new PgDialect().sqlToQuery(
        onConflictDoUpdate.mock.calls[0]![0].setWhere,
      );
      expect(sql).toContain(`now() - interval '${interval}'`);
      expect(sql).toContain('"leaseExpiresAt" <= now()');
      expect(sql).toContain('"retryAfter" IS NULL');
      expect(sql).toContain('"retryAfter" <= now()');
      expect(params).toEqual(["RUNNING", "FAILED", "COMPLETED"]);
    },
  );

  it("returns null when another worker owns an unexpired lease", async () => {
    const returning = vi.fn().mockResolvedValue([]);
    const onConflictDoUpdate = vi.fn().mockReturnValue({ returning });
    const values = vi.fn().mockReturnValue({ onConflictDoUpdate });
    database.insert.mockReturnValue({ values });

    await expect(
      repository.claimRefresh("PETR4", "12345678000190", "v1"),
    ).resolves.toBeNull();
  });

  it("atomically completes cache replacement only for the current fencing token", async () => {
    const where = vi.fn().mockResolvedValue(undefined);
    const values = vi.fn().mockResolvedValue(undefined);
    const tx = {
      update: vi.fn().mockReturnValue({
        set: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            returning: vi.fn().mockResolvedValue([{ ticker: "PETR4" }]),
          }),
        }),
      }),
      delete: vi.fn().mockReturnValue({ where }),
      insert: vi.fn().mockReturnValue({ values }),
    };
    database.transaction.mockImplementation(
      (callback: (transaction: typeof tx) => unknown) => callback(tx),
    );

    await expect(
      repository.completeRefresh("PETR4", "12345678000190", "v1", "lease-1", [
        period,
      ]),
    ).resolves.toBe(true);
    expect(database.transaction).toHaveBeenCalledOnce();
    expect(tx.update).toHaveBeenCalledOnce();
    expect(tx.delete).toHaveBeenCalledOnce();
    expect(tx.insert).toHaveBeenCalledOnce();
    expect(values).toHaveBeenCalledWith([
      expect.objectContaining({
        parentNetIncome: "9",
        parentNetIncomeAccount: "3.11.01",
        nonControllingNetIncome: "1",
        nonControllingNetIncomeAccount: "3.11.02",
        nonControllingEquity: "5",
        nonControllingEquityAccount: "2.03.09",
      }),
    ]);
  });

  it("does not replace cache after another worker takes the lease", async () => {
    const tx = {
      update: vi.fn().mockReturnValue({
        set: vi.fn().mockReturnValue({
          where: vi
            .fn()
            .mockReturnValue({ returning: vi.fn().mockResolvedValue([]) }),
        }),
      }),
      delete: vi.fn(),
      insert: vi.fn(),
    };
    database.transaction.mockImplementation(
      (callback: (transaction: typeof tx) => unknown) => callback(tx),
    );

    await expect(
      repository.completeRefresh("PETR4", "12345678000190", "v1", "old", [
        period,
      ]),
    ).resolves.toBe(false);
    expect(tx.delete).not.toHaveBeenCalled();
    expect(tx.insert).not.toHaveBeenCalled();
  });

  it("preserves existing cache when the provider has no validated periods", async () => {
    await expect(
      repository.completeRefresh(
        "PETR4",
        "12345678000190",
        "v1",
        "lease-1",
        [],
      ),
    ).resolves.toBe(false);
    expect(database.transaction).not.toHaveBeenCalled();
  });

  it("marks only the current lease failed", async () => {
    const where = vi.fn().mockResolvedValue(undefined);
    const set = vi.fn().mockReturnValue({ where });
    database.update.mockReturnValue({ set });

    await expect(
      repository.failRefresh(
        "PETR4",
        "12345678000190",
        "v1",
        "lease-1",
        "PROVIDER_ERROR",
      ),
    ).resolves.toBeUndefined();
    expect(set).toHaveBeenCalledOnce();
    expect(where).toHaveBeenCalledOnce();
  });
});

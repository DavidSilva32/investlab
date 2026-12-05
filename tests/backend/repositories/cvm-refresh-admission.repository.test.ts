import { beforeEach, describe, expect, it, vi } from "vitest";
import type { getDatabaseClient } from "@/infrastructure/database/client";

const db = vi.hoisted(() => ({ transaction: vi.fn() }));
vi.mock("@/infrastructure/database/client", () => ({
  getDatabaseClient: () => db,
}));

import { CvmRefreshAdmissionRepository } from "@/backend/repositories/cvm-refresh-admission.repository";
import { DataSourceRefreshRepository } from "@/backend/repositories/data-source-refresh.repository";
import { StockFundamentalsRepository } from "@/backend/repositories/stock-fundamentals.repository";

const work = {
  ticker: "PETR4",
  cnpj: "33000167000101",
  sourceVersion: "v1",
  mode: "admin",
} as const;

type Transaction = Parameters<
  Parameters<ReturnType<typeof getDatabaseClient>["transaction"]>[0]
>[0];
const tx = { execute: vi.fn(), insert: vi.fn() } as unknown as Transaction;
const source = new DataSourceRefreshRepository();
const issuers = new StockFundamentalsRepository();
const admission = new CvmRefreshAdmissionRepository(source, issuers);
const reserveSource = vi.spyOn(source, "claimCvmStatements");
const reserveIssuer = vi.spyOn(issuers, "claimRefresh");

beforeEach(() => {
  vi.resetAllMocks();
  db.transaction.mockImplementation(async (run) => run(tx));
});

describe("CVM source and issuer admission", () => {
  it("acquires both reservations in the same transaction", async () => {
    reserveSource.mockResolvedValue("source-token");
    reserveIssuer.mockResolvedValue("issuer-token");
    await expect(admission.claim(work)).resolves.toEqual({
      status: "reserved",
      sourceToken: "source-token",
      issuerToken: "issuer-token",
    });
    expect(reserveSource).toHaveBeenCalledExactlyOnceWith(tx);
    expect(reserveIssuer).toHaveBeenCalledExactlyOnceWith(
      "PETR4",
      "33000167000101",
      "v1",
      "admin",
      tx,
    );
  });

  it("does not reserve the issuer when the source is busy", async () => {
    reserveSource.mockResolvedValue(null);
    await expect(admission.claim(work)).resolves.toEqual({
      status: "source_busy",
    });
    expect(reserveIssuer).not.toHaveBeenCalled();
  });

  it("throws inside the transaction so a rejected issuer rolls back the source change", async () => {
    const rolledBack = vi.fn();
    db.transaction.mockImplementation(async (run) => {
      try {
        return await run(tx);
      } catch (error) {
        rolledBack();
        throw error;
      }
    });
    reserveSource.mockResolvedValue("source-token");
    reserveIssuer.mockResolvedValue(null);
    await expect(admission.claim(work)).resolves.toEqual({
      status: "issuer_not_due",
    });
    expect(rolledBack).toHaveBeenCalledOnce();
  });

  it("does not present a database error as a busy source", async () => {
    db.transaction.mockRejectedValue(new Error("Database unavailable"));
    await expect(admission.claim(work)).rejects.toThrow("Database unavailable");
  });
});

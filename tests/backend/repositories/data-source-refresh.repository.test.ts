import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const database = vi.hoisted(() => ({ execute: vi.fn() }));
vi.mock("@/infrastructure/database/client", () => ({
  getDatabaseClient: () => database,
}));

import { DataSourceRefreshRepository } from "@/backend/repositories/data-source-refresh.repository";

const repository = new DataSourceRefreshRepository();
const token = "4347bb7c-a102-48b7-8fd0-3be5964eca91";
const sql = () =>
  new PgDialect().sqlToQuery(database.execute.mock.calls[0]![0]);

beforeEach(() => database.execute.mockReset());

describe("CVM statement lease", () => {
  it("distinguishes expired work from active work without exposing the token", async () => {
    const status = {
      status: "EXPIRED",
      startedAt: new Date("2026-01-01T09:00:00Z"),
      finishedAt: null,
      lastSucceededAt: new Date("2025-12-31T09:00:00Z"),
      retryAfter: null,
    };
    database.execute.mockResolvedValue({ rows: [status] });
    await expect(repository.getCvmStatementsStatus()).resolves.toEqual(status);
    expect(sql().sql).toContain("THEN 'EXPIRED'");
    expect(sql().sql).not.toContain('"leaseToken"');
    expect(sql().params).toEqual(["cvm-statements"]);
  });

  it("returns null before the first run", async () => {
    database.execute.mockResolvedValue({ rows: [] });
    await expect(repository.getCvmStatementsStatus()).resolves.toBeNull();
  });

  it("returns an admitted token from an atomic conflict-gated claim", async () => {
    database.execute.mockResolvedValue({ rows: [{ token }] });
    await expect(repository.claimCvmStatements()).resolves.toBe(token);

    expect(sql().params).toEqual(["cvm-statements", expect.any(String)]);
    expect(sql().params[1]).toMatch(/^[a-f0-9-]{36}$/);
    expect(sql().sql).toContain('ON CONFLICT ("source") DO UPDATE SET');
    expect(sql().sql).toContain('lease."leaseExpiresAt" <= clock_timestamp()');
    expect(sql().sql).toContain(
      'lease."retryAfter" IS NULL OR lease."retryAfter" <= clock_timestamp()',
    );
    expect(sql().sql).toContain("interval '6 minutes'");
    expect(database.execute).toHaveBeenCalledOnce();
  });

  it("does not claim a token while another execution or cooldown is active", async () => {
    database.execute.mockResolvedValue({ rows: [] });
    await expect(repository.claimCvmStatements()).resolves.toBeNull();
  });

  it("records success only for an active owner", async () => {
    database.execute.mockResolvedValue({ rows: [{ token }] });
    await expect(
      repository.finishCvmStatements(token, { status: "COMPLETED" }),
    ).resolves.toBe(true);
    expect(sql().params).toEqual([
      "COMPLETED",
      true,
      null,
      "cvm-statements",
      token,
    ]);
    expect(sql().sql).toContain('"leaseToken" = $5');
    expect(sql().sql).toContain('"leaseExpiresAt" > clock_timestamp()');
    expect(sql().sql).toContain('ELSE "lastSucceededAt" END');
  });

  it("passes a provider retry time to PostgreSQL without altering the last success", async () => {
    database.execute.mockResolvedValue({ rows: [{ token }] });
    const retryAfter = new Date("2027-01-01T09:00:00Z");
    await expect(
      repository.finishCvmStatements(token, { status: "FAILED", retryAfter }),
    ).resolves.toBe(true);
    expect(sql().params).toEqual([
      "FAILED",
      false,
      retryAfter.toISOString(),
      "cvm-statements",
      token,
    ]);
  });

  it("does not mark data as updated after an auxiliary archive read", async () => {
    database.execute.mockResolvedValue({ rows: [{ token }] });
    await expect(
      repository.finishCvmStatements(token, {
        status: "COMPLETED",
        recordSuccess: false,
      }),
    ).resolves.toBe(true);
    expect(sql().params).toEqual([
      "COMPLETED",
      false,
      null,
      "cvm-statements",
      token,
    ]);
  });

  it("returns false when the lease no longer belongs to this execution", async () => {
    database.execute.mockResolvedValue({ rows: [] });
    await expect(
      repository.finishCvmStatements(token, {
        status: "FAILED",
        retryAfter: null,
      }),
    ).resolves.toBe(false);
  });
});

it("keeps the BRAPI slot separate from CVM", async () => {
  database.execute.mockResolvedValue({ rows: [{ token }] });
  expect(await repository.claimBrapiQuotes()).toBe(token);
  expect(sql().params[0]).toBe("brapi-quotes");
  database.execute.mockClear();
  database.execute.mockResolvedValueOnce({
    rows: [
      {
        status: "FAILED",
        startedAt: "2026-12-04 20:05:00+00",
        finishedAt: "2026-12-04 20:06:00+00",
        lastSucceededAt: null,
        retryAfter: "2026-12-04 20:15:00+00",
      },
    ],
  });
  expect(await repository.getBrapiQuotesStatus()).toMatchObject({
    status: "FAILED",
    retryAfter: new Date("2026-12-04T20:15:00Z"),
  });
  expect(sql().params).toEqual(["brapi-quotes"]);
  database.execute.mockClear();
  expect(
    await repository.finishBrapiQuotes(token, { status: "COMPLETED" }),
  ).toBe(true);
  expect(sql().params).toEqual([
    "COMPLETED",
    true,
    null,
    "brapi-quotes",
    token,
  ]);
});

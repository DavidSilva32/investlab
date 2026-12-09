import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => {
  const query = {
    from: vi.fn(),
    where: vi.fn(),
    limit: vi.fn(),
    orderBy: vi.fn(),
    then: vi.fn(),
  };
  const insert = {
    values: vi.fn(),
    onConflictDoNothing: vi.fn(),
    onConflictDoUpdate: vi.fn(),
  };
  const tx = { execute: vi.fn(), select: vi.fn(), insert: vi.fn() };
  return { tx, query, insert, transaction: vi.fn(), queue: [] as unknown[] };
});
vi.mock("@/infrastructure/auth/data-owner-context", () => ({
  requireDataOwnerId: () => "ficticio",
}));
vi.mock("@/infrastructure/database/client", () => ({
  getDatabaseClient: () => ({ transaction: mocks.transaction }),
}));
import {
  groupMonths,
  lockMonthlyImportReview,
  positionChangeKey,
  proventoKey,
  readMonthlyImportReceipt,
  readMonthlyImportReview,
  recordB3Position,
  recordB3Proventos,
  recordB3Rows,
  recordMonthlyImportChanges,
} from "@/backend/repositories/monthly-import-review.repository";
const tx = mocks.tx as never;
const month = "2026-11",
  date = month + "-03",
  marker = {
    reviewedAt: new Date("2026-11-02T12:00:00Z"),
    bankCursor: 1,
    b3Cursor: 0,
  };
beforeEach(() => {
  vi.resetAllMocks();
  mocks.queue.length = 0;
  mocks.transaction.mockImplementation((fn) => fn(tx));
  mocks.tx.select.mockReturnValue(mocks.query);
  mocks.tx.insert.mockReturnValue(mocks.insert);
  for (const key of ["from", "where", "orderBy"] as const)
    mocks.query[key].mockReturnValue(mocks.query);
  const next = () => Promise.resolve(mocks.queue.shift() ?? []);
  mocks.query.limit.mockImplementation(next);
  mocks.query.then.mockImplementation((resolve) => next().then(resolve));
  mocks.insert.values.mockReturnValue(mocks.insert);
});
describe("monthly import review repository", () => {
  it("rejects unseen events and uses the exact snapshot for each source", async () => {
    const a = { id: 2, source: "bank" };
    const b = { id: 3, source: "b3" };
    mocks.queue.push([marker], [a]);
    const seen = await readMonthlyImportReview(month, null);
    mocks.queue.push([marker], [a, b]);
    expect(await readMonthlyImportReview(month, seen!.snapshot)).toBeNull();
    expect(mocks.tx.insert).not.toHaveBeenCalled();
    mocks.queue.push([marker], [a, b]);
    const refreshed = await readMonthlyImportReview(month, null);
    mocks.queue.push([marker], [a, b]);
    expect(
      await readMonthlyImportReview(month, refreshed!.snapshot),
    ).toMatchObject({ changes: [] });
    expect(mocks.tx.execute).toHaveBeenCalledBefore(mocks.tx.insert);
    expect(mocks.insert.values).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "ficticio",
        month,
        bankCursor: 2,
        b3Cursor: 3,
      }),
    );
  });
  it("reads and marks a first visit without a marker and reads scoped receipts", async () => {
    mocks.queue.push([], []);
    const first = await readMonthlyImportReview(month, null);
    expect(first).toMatchObject({ reviewedAt: null, changes: [] });
    mocks.queue.push([], []);
    expect(await readMonthlyImportReview(month, first!.snapshot)).toMatchObject(
      { changes: [] },
    );
    mocks.queue.push([], [{ id: 1, result: "resultado fictício" }]);
    expect(await readMonthlyImportReceipt(month, 2)).toBeNull();
    expect(await readMonthlyImportReceipt(month, 1)).toEqual({
      id: 1,
      result: "resultado fictício",
    });
    await lockMonthlyImportReview(tx, "outro");
  });
  it("writes an event only for months that changed and keeps the original label", async () => {
    await recordMonthlyImportChanges(tx, "owner", "bank", "id", {}, null);
    expect(mocks.tx.insert).not.toHaveBeenCalled();
    await recordMonthlyImportChanges(
      tx,
      "owner",
      "bank",
      "id",
      { [month]: "hash" },
      "Conta fictícia",
    );
    expect(mocks.insert.values).toHaveBeenCalledWith([
      {
        userId: "owner",
        source: "bank",
        month,
        importId: "id",
        changeKey: "hash",
        resultLabel: "Conta fictícia",
      },
    ]);
    expect(mocks.insert.onConflictDoNothing).toHaveBeenCalledOnce();
  });
  it("groups actual reference months and deduplicates same-value movement or trade rows", async () => {
    expect(
      Object.keys(
        groupMonths([
          [date, "a"],
          [date, "a"],
          ["2026-12-04", "b"],
        ]),
      ),
    ).toEqual([month, "2026-12"]);
    await recordB3Rows(tx, "owner", "id", "trade", [], "file");
    expect(mocks.tx.select).not.toHaveBeenCalled();
    for (const kind of ["trade", "movement"] as const) {
      mocks.queue.push([{ key: "known" }]);
      await recordB3Rows(tx, "owner", "old", kind, [[date, "known"]], "file");
      expect(mocks.tx.insert).not.toHaveBeenCalled();
      mocks.queue.push([]);
      await recordB3Rows(tx, "owner", "new", kind, [[date, "new"]], "file");
      expect(mocks.tx.insert).toHaveBeenCalled();
      mocks.tx.insert.mockClear();
    }
  });
  it("detects position state changes including a same-snapshot enrichment", async () => {
    const a = {
      product: " FIct3 ",
      quantity: "01.000",
      totalValue: null,
    } as never;
    const b = { product: "FICT3", quantity: "1", totalValue: "-0.00" } as never;
    const c = { product: "FICT3", quantity: "1", totalValue: "0" } as never;
    expect(positionChangeKey(date, [b])).toEqual(positionChangeKey(date, [c]));
    expect(positionChangeKey(date, [a])).not.toEqual(
      positionChangeKey(date, [b]),
    );
    mocks.queue.push([{ id: "previous" }], [b]);
    await recordB3Position(
      tx,
      "owner",
      "import",
      "snapshot",
      date,
      [c],
      "same data",
    );
    expect(mocks.tx.insert).not.toHaveBeenCalled();
    mocks.queue.push([{ id: "previous" }], [a]);
    await recordB3Position(
      tx,
      "owner",
      "import",
      "snapshot",
      date,
      [b],
      "changed",
    );
    mocks.queue.push([]);
    await recordB3Position(
      tx,
      "owner",
      "import",
      "snapshot",
      date,
      [a],
      "first",
    );
    mocks.queue.push([b]);
    await recordB3Position(
      tx,
      "owner",
      "import",
      "snapshot",
      date,
      null,
      "existing ID",
    );
    expect(mocks.tx.insert).toHaveBeenCalledTimes(3);
  });
  it("records only received dividends not already found in an import", async () => {
    const sample = {
      paymentDate: date,
      product: "FICT3",
      eventType: "Dividendo",
      institution: null,
      quantity: "1",
      unitPrice: "1",
      netValue: "1",
    };
    expect(proventoKey(sample)).toBe(
      proventoKey({ ...sample, netValue: "01.00" }),
    );
    await recordB3Proventos(tx, "owner", "none", [], "file");
    mocks.queue.push([sample]);
    await recordB3Proventos(tx, "owner", "old", [sample], "duplicate");
    expect(mocks.tx.insert).not.toHaveBeenCalled();
    mocks.queue.push([sample]);
    await recordB3Proventos(
      tx,
      "owner",
      "new",
      [{ ...sample, netValue: "2" }],
      "real",
    );
    expect(mocks.tx.insert).toHaveBeenCalledOnce();
  });
});

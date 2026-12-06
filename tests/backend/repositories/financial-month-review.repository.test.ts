import { beforeEach, describe, expect, it, vi } from "vitest";
import { financialMonthReviewRepository as repo } from "@/backend/repositories/financial-month-review.repository";
import { runWithDataOwner } from "@/infrastructure/auth/data-owner-context";

const mock = vi.hoisted(() => ({
  select: vi.fn(),
  selectDistinct: vi.fn(),
  transaction: vi.fn(),
  parse: vi.fn(),
  rows: vi.fn(),
  defaultMapping: vi.fn(),
  lock: vi.fn(),
  monthLock: vi.fn(),
}));
vi.mock("@/infrastructure/database/client", () => ({
  getDatabaseClient: () => mock,
}));
vi.mock("@/backend/repositories/financial-month-close.repository", () => ({
  financialMonthCloseRepository: {
    acquireFinancialWriteLock: mock.lock,
    acquireMonthLocks: mock.monthLock,
  },
}));
vi.mock("@/backend/services/financial-statement-import.service", () => ({
  defaultMapping: mock.defaultMapping,
}));
vi.mock("@/backend/services/financial-statement-import-parser", () => ({
  parseStatementFile: mock.parse,
  parseStatementRows: mock.rows,
}));
vi.mock("@/lib/valuation-date", () => ({
  todayInSaoPaulo: () => "2026-12-06",
}));
const asOwner = <T>(operation: () => T) =>
  runWithDataOwner("fictitious", operation);
const month = "2026-11";
const account = "Conta fictícia";
const source = Buffer.from("not a real statement");
const proof = {
  month,
  account,
  openingBalance: "100,00",
  closingBalance: "65,00",
  statement: { name: "fake.csv", buffer: source },
};
const ledgerRow = {
  id: "entry",
  kind: "EXPENSE",
  actualAmount: "35.00",
  actualDate: "2026-11-15",
  reviewStatus: "NONE",
};
const read = (rows: unknown[]) => {
  const where = () => Promise.resolve(rows);
  return { from: () => ({ where, innerJoin: () => ({ where }) }) };
};
const distinct = (rows: unknown[]) => ({
  from: () => ({ where: () => ({ orderBy: () => Promise.resolve(rows) }) }),
});
function txQueue(pages: unknown[][], marker = true) {
  const select = vi.fn();
  pages.forEach((rows) => select.mockReturnValueOnce(read(rows)));
  const award = vi.fn().mockResolvedValue(undefined);
  const awardValues = vi.fn(() => ({ onConflictDoNothing: award }));
  const markerValues = vi.fn(() => ({
    onConflictDoNothing: () => ({
      returning: async () => (marker ? [{ account }] : []),
    }),
  }));
  const insert = vi
    .fn()
    .mockReturnValueOnce({ values: markerValues })
    .mockReturnValueOnce({ values: awardValues });
  const updateWhere = vi.fn().mockResolvedValue(undefined);
  const updateSet = vi.fn(() => ({ where: updateWhere }));
  const update = vi.fn(() => ({ set: updateSet }));
  const tx = { select, insert, update };
  mock.transaction.mockImplementation(async (operation) => operation(tx));
  return { tx, awardValues, markerValues, updateSet };
}

describe("financial month review repository scope", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mock.parse.mockReturnValue({
      hash: "example",
      headers: [],
      rows: [],
      declaredPeriod: { start: "2026-11-01", end: "2026-11-30" },
    });
    mock.rows.mockReturnValue([
      {
        sourceRow: 4,
        kind: "EXPENSE",
        actualDate: "2026-11-15",
        amount: 35,
        errors: [],
      },
    ]);
  });
  it("states only which months/accounts can proceed, not guaranteeing final coverage", async () => {
    await expect(asOwner(() => repo.status("2026-12"))).resolves.toMatchObject({
      status: "blocked",
    });
    mock.select
      .mockReturnValueOnce(read([{ account }]))
      .mockReturnValue(read([]));
    await expect(asOwner(() => repo.status(month, account))).resolves.toEqual({
      status: "confirmed",
      account,
    });
    mock.selectDistinct
      .mockReturnValueOnce(distinct([{ account }]))
      .mockReturnValueOnce(
        distinct([{ account }, { account: "Segunda conta fictícia" }]),
      )
      .mockReturnValueOnce(distinct([]));
    await expect(asOwner(() => repo.status(month, account))).resolves.toEqual({
      status: "ready",
      account,
    });
    await expect(asOwner(() => repo.status(month))).resolves.toEqual({
      status: "ready",
    });
    await expect(asOwner(() => repo.status(month))).resolves.toMatchObject({
      status: "blocked",
    });
  });
  it("rejects the open calendar month or a file that the original parser cannot safely read", async () => {
    await expect(
      asOwner(() => repo.confirm({ ...proof, month: "2026-12" })),
    ).resolves.toMatchObject({ status: "blocked" });
    mock.parse.mockImplementation(() => {
      throw Error("private detail");
    });
    await expect(asOwner(() => repo.confirm(proof))).resolves.toMatchObject({
      status: "blocked",
      reason: expect.not.stringContaining("private detail"),
    });
    expect(mock.transaction).not.toHaveBeenCalled();
  });
  it.each([false, true])(
    "only refreshes a previously confirmed marker when there is a real update (%s)",
    async (ledgerChanged) => {
      const { tx, updateSet } = txQueue([
        [{ id: "file", account }],
        [{ sourceRow: 4, entryId: "entry" }],
        [ledgerRow],
        [{ account, statement: "file", ledgerChanged }],
      ]);
      await expect(asOwner(() => repo.confirm(proof))).resolves.toEqual({
        status: "confirmed",
        account,
      });
      expect(mock.lock).toHaveBeenCalledWith(tx, "fictitious");
      expect(mock.monthLock).toHaveBeenCalledWith(tx, "fictitious", [month]);
      expect(tx.insert).not.toHaveBeenCalled();
      expect(updateSet).toHaveBeenCalledTimes(ledgerChanged ? 1 : 0);
    },
  );
  it.each([{ selected: [] }, { selected: [{ id: "file", account: null }] }])(
    "blocks when no linked imported source can be proved",
    async ({ selected }) => {
      const { tx } = txQueue([selected]);
      await expect(asOwner(() => repo.confirm(proof))).resolves.toMatchObject({
        status: "blocked",
        reason: expect.stringContaining("não foi importado"),
      });
      expect(tx.insert).not.toHaveBeenCalled();
    },
  );
  it("does not turn inconsistent ledger evidence into a stored marker", async () => {
    const { tx } = txQueue([[{ id: "file", account }], [], [ledgerRow]]);
    await expect(asOwner(() => repo.confirm(proof))).resolves.toMatchObject({
      status: "blocked",
    });
    expect(tx.insert).not.toHaveBeenCalled();
  });
  it.each([true, false])(
    "stores only the marker and conditionally grants the once-per-account reward (%s)",
    async (createsMarker) => {
      const { tx, awardValues, markerValues } = txQueue(
        [
          [{ id: "file", account }],
          [{ sourceRow: 4, entryId: "entry" }],
          [ledgerRow],
          [],
        ],
        createsMarker,
      );
      await expect(asOwner(() => repo.confirm(proof))).resolves.toEqual({
        status: "confirmed",
        account,
      });
      expect(markerValues).toHaveBeenCalledExactlyOnceWith({
        userId: "fictitious",
        month,
        accountAlias: account,
        statementImportId: "file",
      });
      expect(tx.insert).toHaveBeenCalledTimes(createsMarker ? 2 : 1);
      if (createsMarker)
        expect(awardValues).toHaveBeenCalledExactlyOnceWith({
          userId: "fictitious",
          code: "first-month-reviewed",
          recognition: "first-verified",
        });
      else expect(awardValues).not.toHaveBeenCalled();
    },
  );
});

it("never advertises an unidentified or whitespace statement account", async () => {
  mock.selectDistinct.mockReturnValueOnce(
    distinct([{ account: null }, { account: "   " }]),
  );
  await expect(asOwner(() => repo.status(month))).resolves.toMatchObject({
    status: "blocked",
    reason: expect.stringMatching(/extrato completo/),
  });
});

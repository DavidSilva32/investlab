import { describe, expect, it } from "vitest";
import {
  accountKeys,
  lastDayOfReviewMonth,
  monthAfter,
  parseReviewedBalance,
  reconcileAccountMonth,
  validFinanceReviewMonth,
  type ReviewEntry,
} from "@/lib/finance-month-review";

const row = (id: string, options: Partial<ReviewEntry> = {}): ReviewEntry => ({
  id,
  description: id,
  accountAlias: "Conta A",
  channel: "ACCOUNT",
  kind: "INCOME",
  actualDate: "2026-11-10",
  actualAmount: "10.10",
  ...options,
});

const base = {
  month: "2026-11",
  accountId: "conta a",
  start: "2026-11-05",
  end: "2026-11-15",
  openingBalance: "0,00",
  closingBalance: "0,10",
  entries: [
    row("renda", { accountAlias: " Conta A " }),
    row("transferência", { kind: "EXPENSE", actualAmount: "15.00" }),
    row("transferência do outro lado", {
      accountAlias: "Conta B",
      actualAmount: "15.00",
    }),
    row("estorno na conta", { actualAmount: "5.00" }),
    row("cartão", { channel: "CARD" }),
    row("sem conta", { accountAlias: null }),
    row("previsto", { actualDate: null }),
    row("sem valor", { actualAmount: null }),
    row("antes", { actualDate: "2026-11-04" }),
    row("depois", { actualDate: "2026-11-16" }),
  ],
};

describe("revisão de um mês", () => {
  it("validates months and works across year and leap-day boundaries", () => {
    expect(validFinanceReviewMonth("2026-11")).toBe(true);
    expect(validFinanceReviewMonth("2026-00")).toBe(false);
    expect(monthAfter("2026-12")).toBe("2027-01");
    expect(lastDayOfReviewMonth("2024-02")).toBe("2024-02-29");
  });

  it.each([
    ["0", 0n],
    [" -R$ 1.234,56 ", -123456n],
    ["20,5", 2050n],
    ["", null],
    ["12.50", null],
    ["1.234,567", null],
    ["42x", null],
  ])("parses %s into exact signed cents", (value, cents) => {
    expect(parseReviewedBalance(value)).toBe(cents);
  });

  it("normalizes aliases and compares cash movements only for the selected account and actual dates", () => {
    expect(accountKeys(base.entries)).toEqual([
      { id: "conta a", label: "Conta A" },
      { id: "conta b", label: "Conta B" },
    ]);
    const result = reconcileAccountMonth(base)!;
    expect(result).toMatchObject({
      expected: 10n,
      reported: 10n,
      difference: 0n,
    });
    expect(
      result.rows.map(({ entry, signedCents }) => [entry.id, signedCents]),
    ).toEqual([
      ["renda", 1010n],
      ["transferência", -1500n],
      ["estorno na conta", 500n],
    ]);
    expect(
      reconcileAccountMonth({ ...base, closingBalance: "0,09" })?.difference,
    ).toBe(-1n);
    expect(
      reconcileAccountMonth({ ...base, closingBalance: "0,11" })?.difference,
    ).toBe(1n);
    expect(
      reconcileAccountMonth({
        ...base,
        start: "2026-11-01",
        end: "2026-11-01",
        closingBalance: "0",
      })?.rows,
    ).toEqual([]);
  });

  it.each([
    { month: "2026-13" },
    { accountId: "outra" },
    { start: "2026-11-5" },
    { start: "2026-10-01" },
    { start: "2026-11-00" },
    { start: "2026-11-31" },
    { start: "2026-11-15", end: "2026-11-04" },
    { openingBalance: "" },
    { closingBalance: "" },
    { end: "2026-12-01" },
  ])(
    "does not calculate without a valid account, range and both balances: %j",
    (input) => {
      expect(reconcileAccountMonth({ ...base, ...input })).toBeNull();
    },
  );
});

import { afterEach, expect, it, vi } from "vitest";
const search = vi.hoisted(() => vi.fn());
vi.mock("@/backend/repositories/financial.repository", () => ({
  financialRepository: { searchEntries: search },
}));
import {
  financialEntrySearchSchema,
  searchFinancialEntries,
} from "@/backend/services/financial-entry-search.service";

afterEach(() => {
  vi.useRealTimers();
  search.mockReset();
});

it("normalizes accented terms, uses São Paulo months and returns a maximum of 20 matches", async () => {
  const rows = Array.from({ length: 21 }, (_, index) => ({
    id: `entry-${index}`,
    description: "Café",
    date: "2026-12-31",
    amount: "5.00",
    category: "Alimentação",
    basis: "actual",
  }));
  search.mockResolvedValue(rows);
  const input = financialEntrySearchSchema.parse({
    term: "  CAFÉ_%  ",
    categoryId: "c4a39951-dbf7-4bbc-a52a-beca742c724a",
    amount: "5.00",
    page: 2,
  });
  const result = await searchFinancialEntries(
    input,
    new Date("2027-01-01T02:00:00Z"),
  );
  expect(search).toHaveBeenCalledWith({
    start: "2026-01-01",
    end: "2026-12-31",
    term: "cafe_%",
    amount: "5.00",
    categoryId: input.categoryId,
    offset: 20,
    limit: 21,
  });
  expect(result.matches).toEqual(rows.slice(0, 20));
  expect(result.hasMore).toBe(true);

  const last = await searchFinancialEntries(
    { ...input, page: 500 },
    new Date("2027-01-01T03:00:00Z"),
  );
  expect(last).toMatchObject({
    start: "2026-02-01",
    end: "2027-01-31",
    hasMore: false,
  });
});

it("keeps no results distinct and rejects blank descriptions, invalid filters and excessive pages", async () => {
  vi.setSystemTime(new Date("2026-07-12T14:00:00Z"));
  search.mockResolvedValue([]);
  expect(await searchFinancialEntries({ term: "Padaria", page: 1 })).toEqual({
    start: "2025-08-01",
    end: "2026-07-31",
    matches: [],
    hasMore: false,
  });
  for (const input of [
    { term: "...", page: 1 },
    { term: "X", page: 1 },
    { term: "Compra", amount: "12,00", page: 1 },
    { term: "Compra", categoryId: "category", page: 1 },
    { term: "Compra", page: 501 },
  ]) {
    expect(financialEntrySearchSchema.safeParse(input).success).toBe(false);
  }
});

import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, expect, it, vi } from "vitest";
import { runWithDataOwner } from "@/infrastructure/auth/data-owner-context";
import { financialCategoryBudgets } from "@/infrastructure/database/schema";

const mock = vi.hoisted(() => ({ getDatabaseClient: vi.fn() }));
vi.mock("@/infrastructure/database/client", () => mock);
import { financialCategoryBudgetRepository as repository } from "@/backend/repositories/financial-category-budget.repository";

const month = "2026-12-01";
const owner = "budget-owner";
const budget = {
  categoryId: "24e0fa40-0563-4e4e-a52e-64fab0e6f79f",
  amount: "123.45",
};
beforeEach(() => mock.getDatabaseClient.mockReset());

it("filters monthly budget reads by authenticated owner and month", async () => {
  const query = {
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockResolvedValue([budget]),
  };
  mock.getDatabaseClient.mockReturnValue(query);
  await expect(
    runWithDataOwner(owner, () => repository.list(month)),
  ).resolves.toEqual([budget]);
  expect(query.from).toHaveBeenCalledWith(financialCategoryBudgets);
  const predicate = new PgDialect().sqlToQuery(query.where.mock.calls[0]![0]);
  expect(predicate.params).toEqual([owner, month]);
});

it("writes atomically with owner, month and category as the conflict key", async () => {
  const query = {
    insert: vi.fn().mockReturnThis(),
    values: vi.fn().mockReturnThis(),
    onConflictDoUpdate: vi.fn().mockResolvedValue(undefined),
  };
  mock.getDatabaseClient.mockReturnValue(query);
  await runWithDataOwner(owner, () => repository.save(month, budget));
  expect(query.values).toHaveBeenCalledExactlyOnceWith({
    userId: owner,
    monthStart: month,
    ...budget,
  });
  expect(query.onConflictDoUpdate).toHaveBeenCalledExactlyOnceWith({
    target: [
      financialCategoryBudgets.userId,
      financialCategoryBudgets.monthStart,
      financialCategoryBudgets.categoryId,
    ],
    set: { amount: budget.amount },
  });
});

it("deletes only the selected month and category of the authenticated owner", async () => {
  const query = {
    delete: vi.fn().mockReturnThis(),
    where: vi.fn().mockResolvedValue(undefined),
  };
  mock.getDatabaseClient.mockReturnValue(query);
  await runWithDataOwner(owner, () =>
    repository.remove(month, budget.categoryId),
  );
  const predicate = new PgDialect().sqlToQuery(query.where.mock.calls[0]![0]);
  expect(predicate.params).toEqual([owner, month, budget.categoryId]);
});

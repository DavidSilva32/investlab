import { and, eq } from "drizzle-orm";
import { financialCategoryBudgets as budgets } from "@/infrastructure/database/schema";
import { getDatabaseClient } from "@/infrastructure/database/client";
import { requireDataOwnerId } from "@/infrastructure/auth/data-owner-context";

export type CategoryBudget = { categoryId: string; amount: string };

export const financialCategoryBudgetRepository = {
  async list(monthStart: string): Promise<CategoryBudget[]> {
    const userId = requireDataOwnerId();
    return getDatabaseClient()
      .select({ categoryId: budgets.categoryId, amount: budgets.amount })
      .from(budgets)
      .where(
        and(eq(budgets.userId, userId), eq(budgets.monthStart, monthStart)),
      )
      .orderBy(budgets.categoryId);
  },

  async save(monthStart: string, { categoryId, amount }: CategoryBudget) {
    const userId = requireDataOwnerId();
    await getDatabaseClient()
      .insert(budgets)
      .values({ userId, monthStart, categoryId, amount })
      .onConflictDoUpdate({
        target: [budgets.userId, budgets.monthStart, budgets.categoryId],
        set: { amount },
      });
  },

  async remove(monthStart: string, categoryId: string) {
    const userId = requireDataOwnerId();
    await getDatabaseClient()
      .delete(budgets)
      .where(
        and(
          eq(budgets.userId, userId),
          eq(budgets.monthStart, monthStart),
          eq(budgets.categoryId, categoryId),
        ),
      );
  },
};

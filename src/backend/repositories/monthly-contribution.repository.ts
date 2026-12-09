import { and, eq } from "drizzle-orm";
import { requireDataOwnerId } from "@/infrastructure/auth/data-owner-context";
import { getDatabaseClient } from "@/infrastructure/database/client";
import { monthlyContributions } from "@/infrastructure/database/schema";
import type { MonthlyContribution } from "@/lib/monthly-contribution";

type ContributionRow = typeof monthlyContributions.$inferSelect;

function toPublic(row: ContributionRow): MonthlyContribution {
  return {
    month: row.month,
    amountCents: String(row.amountCents),
    source: row.source,
    confirmedAt: row.confirmedAt.toISOString(),
  };
}

export const monthlyContributionRepository = {
  async read(
    month: string,
    reader: Pick<
      ReturnType<typeof getDatabaseClient>,
      "select"
    > = getDatabaseClient(),
  ) {
    const [row] = await reader
      .select()
      .from(monthlyContributions)
      .where(
        and(
          eq(monthlyContributions.userId, requireDataOwnerId()),
          eq(monthlyContributions.month, month),
        ),
      )
      .limit(1);
    return row ? toPublic(row) : null;
  },
  async save(month: string, amountCents: string) {
    const values = {
      amountCents: Number(amountCents),
      confirmedAt: new Date(),
    };
    const [row] = await getDatabaseClient()
      .insert(monthlyContributions)
      .values({ userId: requireDataOwnerId(), month, ...values })
      .onConflictDoUpdate({
        target: [monthlyContributions.userId, monthlyContributions.month],
        set: values,
      })
      .returning();
    return toPublic(row);
  },
};

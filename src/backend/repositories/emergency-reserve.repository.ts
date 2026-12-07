import { and, eq } from "drizzle-orm";
import { financialMonthCloseRepository } from "@/backend/repositories/financial-month-close.repository";
import { getDatabaseClient } from "@/infrastructure/database/client";
import { requireDataOwnerId } from "@/infrastructure/auth/data-owner-context";
import { emergencyReserveSettings } from "@/infrastructure/database/schema";

export class EmergencyReserveRepository {
  async getSettings() {
    const userId = requireDataOwnerId();
    const [settings] = await getDatabaseClient()
      .select()
      .from(emergencyReserveSettings)
      .where(
        and(
          eq(emergencyReserveSettings.id, userId),
          eq(emergencyReserveSettings.userId, userId),
        ),
      )
      .limit(1);
    if (!settings) return null;
    return {
      monthlyExpenses: settings?.monthlyExpenses ?? null,
      targetMonths: settings?.targetMonths ?? null,
    };
  }

  async saveSettings(input: {
    monthlyExpenses: string;
    targetMonths: number | null;
  }) {
    const userId = requireDataOwnerId();
    return getDatabaseClient().transaction(async (tx) => {
      // Serialize a first settings insert as well as edits with achievement
      // evaluation. FOR SHARE cannot protect a row that does not yet exist.
      await financialMonthCloseRepository.acquireFinancialWriteLock(tx, userId);
      return tx
        .insert(emergencyReserveSettings)
        .values({
          id: userId,
          userId,
          monthlyExpenses: input.monthlyExpenses,
          targetMonths: input.targetMonths,
        })
        .onConflictDoUpdate({
          target: [
            emergencyReserveSettings.userId,
            emergencyReserveSettings.id,
          ],
          set: {
            monthlyExpenses: input.monthlyExpenses,
            targetMonths: input.targetMonths,
            updatedAt: new Date(),
          },
        })
        .returning();
    });
  }
}

export const emergencyReserveRepository = new EmergencyReserveRepository();

import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDatabaseClient } from "@/infrastructure/database/client";
import { requireDataOwnerId } from "@/infrastructure/auth/data-owner-context";
import {
  achievementCatalog,
  isAchievementCode,
} from "@/lib/achievement-catalog";
import type { ReserveRecognition } from "@/lib/achievement-recognition";
import { accountAchievements } from "@/infrastructure/database/schema";

const reserveAchievement = "reserve-lighthouse" as const;
const availableCodes = Object.keys(achievementCatalog);

type DatabaseTransaction = Parameters<
  Parameters<ReturnType<typeof getDatabaseClient>["transaction"]>[0]
>[0];

function ownedFarol(userId: string) {
  return and(
    eq(accountAchievements.userId, userId),
    eq(accountAchievements.code, reserveAchievement),
  );
}

export function achievementsAvailable() {
  // Previews never use the production database or grant achievements.
  if (process.env.VERCEL_ENV === "preview") return false;
  if (process.env.VERCEL_ENV === "production") {
    return (
      process.env.NODE_ENV === "production" &&
      process.env.INVESTLAB_ACHIEVEMENTS_ENABLED === "true"
    );
  }
  return process.env.NODE_ENV !== "production";
}

export class ReserveAchievementRepository {
  async status() {
    const owner = requireDataOwnerId();
    const rows = await getDatabaseClient()
      .select({
        code: accountAchievements.code,
        deliveryKey: accountAchievements.deliveryKey,
        frameEnabled: accountAchievements.frameEnabled,
      })
      .from(accountAchievements)
      .where(
        and(
          eq(accountAchievements.userId, owner),
          inArray(accountAchievements.code, availableCodes),
        ),
      );
    const reserve = rows.find((row) => row.code === reserveAchievement);
    return {
      earned: Boolean(reserve),
      pending: rows.some((row) => row.deliveryKey === null),
      frameEnabled: reserve?.frameEnabled ?? false,
    };
  }

  async collection() {
    const owner = requireDataOwnerId();
    const rows = await getDatabaseClient()
      .select({
        code: accountAchievements.code,
        earnedAt: accountAchievements.earnedAt,
        recognition: accountAchievements.recognition,
        frameEnabled: accountAchievements.frameEnabled,
      })
      .from(accountAchievements)
      .where(eq(accountAchievements.userId, owner))
      .orderBy(desc(accountAchievements.earnedAt), accountAchievements.code);
    return rows.flatMap(({ code, earnedAt, recognition, frameEnabled }) =>
      isAchievementCode(code)
        ? [
            {
              code,
              earnedAt: earnedAt.toISOString(),
              recognition,
              ...(code === "reserve-lighthouse" ? { frameEnabled } : {}),
            },
          ]
        : [],
    );
  }

  async claim(deliveryKey: string) {
    const owner = requireDataOwnerId();
    const owned = and(
      eq(accountAchievements.userId, owner),
      inArray(accountAchievements.code, availableCodes),
    );
    const projection = {
      code: accountAchievements.code,
      recognition: accountAchievements.recognition,
    };
    return getDatabaseClient().transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${owner}),hashtext('achievement-delivery'))`,
      );
      const [retry] = await tx
        .select(projection)
        .from(accountAchievements)
        .where(and(owned, eq(accountAchievements.deliveryKey, deliveryKey)))
        .limit(1);
      const [next, after] = await tx
        .select(projection)
        .from(accountAchievements)
        .where(and(owned, isNull(accountAchievements.deliveryKey)))
        .orderBy(
          asc(accountAchievements.earnedAt),
          // Wealth levels from a single evaluation share the timestamp.
          // Show the highest first without silently delivering earlier ones.
          desc(sql`case ${accountAchievements.code}
            when 'wealth-100000' then 3
            when 'wealth-50000' then 2
            when 'wealth-10000' then 1
            else 0 end`),
          asc(accountAchievements.code),
        )
        .limit(2);
      if (retry && isAchievementCode(retry.code))
        return {
          achievement: retry.code,
          recognition: retry.recognition,
          ...(next ? { morePending: true } : {}),
        };
      if (!next || !isAchievementCode(next.code)) return { achievement: null };
      await tx
        .update(accountAchievements)
        .set({ deliveryKey })
        .where(
          and(
            owned,
            eq(accountAchievements.code, next.code),
            isNull(accountAchievements.deliveryKey),
          ),
        );
      return {
        achievement: next.code,
        recognition: next.recognition,
        ...(after ? { morePending: true } : {}),
      };
    });
  }

  async chooseFrame(frameEnabled: boolean) {
    const owner = requireDataOwnerId();
    const [record] = await getDatabaseClient()
      .update(accountAchievements)
      .set({ frameEnabled })
      .where(ownedFarol(owner))
      .returning({ frameEnabled: accountAchievements.frameEnabled });
    return record ?? null;
  }

  // The private write path that proves a milestone will pass its original
  // transaction here. No API exposes this and the prototype does not award.
  async unlock(
    transaction: DatabaseTransaction,
    recognition: ReserveRecognition,
  ) {
    const owner = requireDataOwnerId();
    await transaction
      .insert(accountAchievements)
      .values({
        userId: owner,
        code: reserveAchievement,
        recognition,
        earnedAt: sql`clock_timestamp()`,
      })
      .onConflictDoNothing({
        target: [accountAchievements.userId, accountAchievements.code],
      });
  }
}

export const reserveAchievementRepository = new ReserveAchievementRepository();

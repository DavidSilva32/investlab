import { createHash } from "node:crypto";
import { and, desc, eq, lt } from "drizzle-orm";
import { financialMonthCloseRepository } from "@/backend/repositories/financial-month-close.repository";
import { loadConfirmedPaidEssentialMonth } from "@/backend/repositories/financial-paid-essential.repository";
import { reserveAchievementRepository } from "@/backend/repositories/reserve-achievement.repository";
import { requireDataOwnerId } from "@/infrastructure/auth/data-owner-context";
import { getDatabaseClient } from "@/infrastructure/database/client";
import {
  accountAchievements,
  emergencyReserveSettings,
  portfolioObjectiveBalanceReferences,
  portfolioObjectiveReferenceBatches,
  portfolioObjectives,
  reserveAchievementVerificationAnchors,
} from "@/infrastructure/database/schema";
import { lastDayOfReviewMonth } from "@/lib/finance-month-review";
import { decimalToCents } from "@/lib/portfolio-money";
import {
  canRecognizeFirstVerifiedReserve,
  decideReserveVerifiedAward,
  lastThreeClosedMonths,
} from "@/lib/reserve-verified-award";
import { isValidValuationDate, todayInSaoPaulo } from "@/lib/valuation-date";

type Tx = Parameters<
  Parameters<ReturnType<typeof getDatabaseClient>["transaction"]>[0]
>[0];

function ownedBalances(
  tx: Tx,
  owner: string,
  objectiveId: string,
  filter: { referenceId?: string; before?: Date } = {},
) {
  return tx
    .select({
      id: portfolioObjectiveBalanceReferences.id,
      amountCents: portfolioObjectiveBalanceReferences.amountCents,
      observedOn: portfolioObjectiveReferenceBatches.observedOn,
      recordedAt: portfolioObjectiveBalanceReferences.createdAt,
    })
    .from(portfolioObjectiveBalanceReferences)
    .innerJoin(
      portfolioObjectiveReferenceBatches,
      eq(
        portfolioObjectiveReferenceBatches.id,
        portfolioObjectiveBalanceReferences.batchId,
      ),
    )
    .where(
      and(
        eq(portfolioObjectiveBalanceReferences.userId, owner),
        eq(portfolioObjectiveReferenceBatches.userId, owner),
        eq(portfolioObjectiveBalanceReferences.objectiveId, objectiveId),
        filter.referenceId
          ? eq(portfolioObjectiveBalanceReferences.id, filter.referenceId)
          : undefined,
        filter.before
          ? lt(portfolioObjectiveBalanceReferences.createdAt, filter.before)
          : undefined,
      ),
    )
    .orderBy(
      desc(portfolioObjectiveReferenceBatches.observedOn),
      desc(portfolioObjectiveBalanceReferences.createdAt),
      desc(portfolioObjectiveBalanceReferences.id),
    )
    .limit(1);
}

export const reserveVerifiedAwardRepository = {
  async verify() {
    const owner = requireDataOwnerId();
    return getDatabaseClient().transaction(async (tx) => {
      const today = todayInSaoPaulo();
      const months = lastThreeClosedMonths(today);
      // Financial data and its review markers are read under the locks used
      // by writes, imports and corrections to the same months.
      await financialMonthCloseRepository.acquireFinancialWriteLock(tx, owner);
      await financialMonthCloseRepository.acquireMonthLocks(tx, owner, months);

      const [existing] = await tx
        .select({ code: accountAchievements.code })
        .from(accountAchievements)
        .where(
          and(
            eq(accountAchievements.userId, owner),
            eq(accountAchievements.code, "reserve-lighthouse"),
          ),
        );
      if (existing) return { status: "already-earned" } as const;

      // Same objective row lock as explicit writes of recorded balances.
      const [objective] = await tx
        .select({ id: portfolioObjectives.id })
        .from(portfolioObjectives)
        .where(
          and(
            eq(portfolioObjectives.userId, owner),
            eq(portfolioObjectives.kind, "RESERVE"),
          ),
        )
        .for("update");
      const [current] = objective
        ? await ownedBalances(tx, owner, objective.id)
        : [];
      if (
        !objective ||
        !current ||
        !isValidValuationDate(current.observedOn) ||
        current.observedOn < lastDayOfReviewMonth(months[2]) ||
        current.observedOn > today
      )
        return { status: "balance-unavailable" } as const;

      const evidence = [];
      for (const month of months) {
        const proof = await loadConfirmedPaidEssentialMonth(
          tx,
          owner,
          month,
          today,
        );
        if (!proof || proof.amountCents <= 0n)
          return { status: "expenses-unverified" } as const;
        evidence.push({ month, ...proof });
      }
      const floor = evidence.reduce(
        (sum, proof) => sum + proof.amountCents,
        0n,
      );
      const [settings] = await tx
        .select({
          monthlyExpenses: emergencyReserveSettings.monthlyExpenses,
          targetMonths: emergencyReserveSettings.targetMonths,
          updatedAt: emergencyReserveSettings.updatedAt,
        })
        .from(emergencyReserveSettings)
        .where(
          and(
            eq(emergencyReserveSettings.userId, owner),
            eq(emergencyReserveSettings.id, owner),
          ),
        )
        .for("share");
      const monthly = decimalToCents(settings?.monthlyExpenses);
      const configured =
        settings && settings.targetMonths !== null && monthly !== null
          ? monthly * BigInt(settings.targetMonths)
          : 0n;
      const thresholdCents = configured > floor ? configured : floor;
      const proofDigest = createHash("sha256")
        .update(
          JSON.stringify({
            version: 1,
            evidence: evidence.map(({ month, revision }) => [month, revision]),
            threshold: thresholdCents.toString(),
          }),
        )
        .digest("hex");

      const [anchor] = await tx
        .select()
        .from(reserveAchievementVerificationAnchors)
        .where(eq(reserveAchievementVerificationAnchors.userId, owner));
      const [previous] = anchor?.lastBalanceReferenceId
        ? await ownedBalances(tx, owner, objective.id, {
            referenceId: anchor.lastBalanceReferenceId,
          })
        : [];
      const [priorToSettings] =
        !anchor && settings && settings.updatedAt < current.recordedAt
          ? await ownedBalances(tx, owner, objective.id, {
              before: settings.updatedAt,
            })
          : [];
      const currentBalance = {
        ...current,
        amountCents: BigInt(current.amountCents),
      };
      const recognition = decideReserveVerifiedAward({
        thresholdCents,
        proofDigest,
        current: currentBalance,
        prior: anchor
          ? {
              proofDigest: anchor.proofDigest,
              balance: previous
                ? { ...previous, amountCents: BigInt(previous.amountCents) }
                : null,
            }
          : null,
        firstVerificationSafe: canRecognizeFirstVerifiedReserve({
          current: currentBalance,
          settingsUpdatedAt: settings?.updatedAt,
          priorToSettings: priorToSettings
            ? {
                ...priorToSettings,
                amountCents: BigInt(priorToSettings.amountCents),
              }
            : undefined,
          thresholdCents,
        }),
      });
      if (
        !anchor ||
        anchor.lastBalanceReferenceId !== current.id ||
        anchor.proofDigest !== proofDigest
      ) {
        await tx
          .insert(reserveAchievementVerificationAnchors)
          .values({
            userId: owner,
            lastBalanceReferenceId: current.id,
            proofDigest,
          })
          .onConflictDoUpdate({
            target: reserveAchievementVerificationAnchors.userId,
            set: { lastBalanceReferenceId: current.id, proofDigest },
          });
      }
      if (recognition) {
        await reserveAchievementRepository.unlock(tx, recognition);
        return { status: "earned" } as const;
      }
      return {
        status:
          currentBalance.amountCents < thresholdCents
            ? "below-threshold"
            : "crossing-unproven",
      } as const;
    });
  },
};

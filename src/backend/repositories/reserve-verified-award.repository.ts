import { createHash } from "node:crypto";
import { and, desc, eq, lt, lte } from "drizzle-orm";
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
  canUseHistoricalReserveSettings,
  decideReserveVerifiedAward,
  lastThreeClosedMonths,
  reserveProgressPercentage,
} from "@/lib/reserve-verified-award";
import { isValidValuationDate, todayInSaoPaulo } from "@/lib/valuation-date";

type Tx = Parameters<
  Parameters<ReturnType<typeof getDatabaseClient>["transaction"]>[0]
>[0];

function ownedBalances(
  tx: Tx,
  owner: string,
  objectiveId: string,
  filter: {
    referenceId?: string;
    before?: Date;
    observedThrough?: string;
  } = {},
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
        filter.observedThrough
          ? lte(
              portfolioObjectiveReferenceBatches.observedOn,
              filter.observedThrough,
            )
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

async function loadRecordedReserve(
  tx: Tx,
  owner: string,
  today: string,
  locking: boolean,
) {
  const objectiveQuery = tx
    .select({ id: portfolioObjectives.id })
    .from(portfolioObjectives)
    .where(
      and(
        eq(portfolioObjectives.userId, owner),
        eq(portfolioObjectives.kind, "RESERVE"),
      ),
    );
  // Writes use the same objective row lock as explicit balance edits.
  const [objective] = await (locking
    ? objectiveQuery.for("update")
    : objectiveQuery);
  if (!objective) return null;
  const [current] = await ownedBalances(tx, owner, objective.id, {
    observedThrough: today,
  });
  if (
    !current ||
    !isValidValuationDate(current.observedOn) ||
    current.observedOn > today
  )
    return null;

  const currentMonths = lastThreeClosedMonths(today);
  const historical =
    current.observedOn < lastDayOfReviewMonth(currentMonths[2]);
  const months = historical
    ? lastThreeClosedMonths(current.observedOn)
    : currentMonths;
  return { objective, current, historical, months };
}

async function loadReserveEvidence(
  tx: Tx,
  owner: string,
  today: string,
  {
    current,
    historical,
    months,
  }: NonNullable<Awaited<ReturnType<typeof loadRecordedReserve>>>,
  locking: boolean,
) {
  // The award caller holds the owner finance lock before the objective lock,
  // serializing participating proof writers before these month locks. The
  // progress reader instead uses one consistent read-only snapshot.
  if (locking)
    await financialMonthCloseRepository.acquireMonthLocks(tx, owner, months);
  const settingQuery = tx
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
    );
  const [settings] = await (locking ? settingQuery.for("share") : settingQuery);
  if (
    historical &&
    !canUseHistoricalReserveSettings(current, settings?.updatedAt)
  )
    return { status: "crossing-unproven" } as const;

  const evidence = [];
  for (const month of months) {
    const proof = await loadConfirmedPaidEssentialMonth(
      tx,
      owner,
      month,
      today,
    );
    if (!proof || proof.amountCents <= 0n) break;
    evidence.push({ month, ...proof });
  }
  // Saved expenses are positive, entered by the owner; the six-month
  // default shown in the calculator is never used as a configured goal.
  const monthly = decimalToCents(settings?.monthlyExpenses);
  const recordedFloor = monthly !== null && monthly > 0n ? monthly * 3n : 0n;
  const hasAllPaidMonths = evidence.length === months.length;
  if (!hasAllPaidMonths && recordedFloor === 0n)
    return { status: "expenses-unverified" } as const;
  const paidFloor = hasAllPaidMonths
    ? evidence.reduce((sum, proof) => sum + proof.amountCents, 0n)
    : 0n;
  const configured =
    settings?.targetMonths && settings.targetMonths > 0 && monthly !== null
      ? monthly * BigInt(settings.targetMonths)
      : 0n;
  const floor = paidFloor > recordedFloor ? paidFloor : recordedFloor;
  const thresholdCents = configured > floor ? configured : floor;
  const revisions = hasAllPaidMonths
    ? evidence.map(({ month, revision }) => [month, revision])
    : [];
  return { status: "proven", thresholdCents, revisions, settings } as const;
}

export const reserveVerifiedAwardRepository = {
  async readProgress(): Promise<number | null> {
    const owner = requireDataOwnerId();
    return getDatabaseClient().transaction(
      async (tx) => {
        const today = todayInSaoPaulo();
        const recorded = await loadRecordedReserve(tx, owner, today, false);
        if (!recorded) return null;
        const evidence = await loadReserveEvidence(
          tx,
          owner,
          today,
          recorded,
          false,
        );
        if (evidence.status !== "proven") return null;
        return reserveProgressPercentage(
          BigInt(recorded.current.amountCents),
          evidence.thresholdCents,
        );
      },
      { accessMode: "read only", isolationLevel: "repeatable read" },
    );
  },
  async verify() {
    const owner = requireDataOwnerId();
    return getDatabaseClient().transaction(async (tx) => {
      const today = todayInSaoPaulo();
      // Financial data and its review markers are read under the locks used
      // by writes, imports and corrections to the same months.
      await financialMonthCloseRepository.acquireFinancialWriteLock(tx, owner);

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

      const recorded = await loadRecordedReserve(tx, owner, today, true);
      if (!recorded) return { status: "balance-unavailable" } as const;
      const { objective, current, historical } = recorded;

      const [anchor] = await tx
        .select()
        .from(reserveAchievementVerificationAnchors)
        .where(eq(reserveAchievementVerificationAnchors.userId, owner));

      // An older observation may establish first verified recognition, but
      // cannot start or continue tracking a contemporary balance crossing.
      if (historical && anchor)
        return { status: "balance-unavailable" } as const;

      const evidence = await loadReserveEvidence(
        tx,
        owner,
        today,
        recorded,
        true,
      );
      if (evidence.status !== "proven") return evidence;
      const { settings, thresholdCents, revisions } = evidence;
      const proofDigest = createHash("sha256")
        .update(
          JSON.stringify({
            version: 1,
            evidence: revisions,
            threshold: thresholdCents.toString(),
          }),
        )
        .digest("hex");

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
        (!historical || recognition === "first-verified") &&
        (!anchor ||
          anchor.lastBalanceReferenceId !== current.id ||
          anchor.proofDigest !== proofDigest)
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

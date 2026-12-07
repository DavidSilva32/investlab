import { and, desc, eq, sql } from "drizzle-orm";
import { portfolioService } from "@/backend/services/portfolio.service";
import type { AttestableWealthObservation } from "@/backend/services/wealth-observation-proof";
import {
  getDataOwnerId,
  requireDataOwnerId,
} from "@/infrastructure/auth/data-owner-context";
import { getDatabaseClient } from "@/infrastructure/database/client";
import {
  accountAchievements,
  portfolioWealthConfirmations,
} from "@/infrastructure/database/schema";
import {
  evaluateWealthMilestones,
  evaluateRecordedWealthMilestones,
  recordedWealthTotal,
  type WealthCode,
} from "@/lib/wealth-milestone-evidence";
import { isEndedReviewMonth } from "@/lib/monthly-review-proof";
import { todayInSaoPaulo } from "@/lib/valuation-date";

type Database = ReturnType<typeof getDatabaseClient>;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
const codes = new Set<WealthCode>([
  "wealth-10000",
  "wealth-50000",
  "wealth-100000",
]);
function isWealthCode(value: string): value is WealthCode {
  return codes.has(value as WealthCode);
}

async function observed(
  owner: string,
  month: string | null,
  requestId?: string,
  tx?: Transaction,
  recordedScope?: true,
  assembleAsOf?: string,
) {
  let result: AttestableWealthObservation | null = null;
  const review = await portfolioService.getMonthlyReview(
    month,
    requestId,
    !recordedScope,
    {
      owner,
      ...(recordedScope ? { recordedScope } : {}),
      ...(assembleAsOf ? { assembleAsOf } : {}),
      capture: (proof) => {
        result = proof;
      },
    },
    tx,
  );
  const proof = result as AttestableWealthObservation | null;
  return { review, proof };
}
function latestUsable(
  data: Awaited<ReturnType<typeof observed>>,
  month: string,
  today: string,
) {
  return (
    isEndedReviewMonth(month, today) &&
    data.review.availablePeriods[0] === month &&
    (data.review.status === "ready" ||
      data.review.status === "no_previous_close") &&
    data.proof
  );
}

export async function getWealthReview(month: string, requestId?: string) {
  const owner = requireDataOwnerId();
  const data = await observed(owner, month, requestId);
  const proof = latestUsable(data, month, todayInSaoPaulo());
  if (!proof)
    return { ...data.review, qualification: { status: "blocked" as const } };
  const [row] = await getDatabaseClient()
    .select()
    .from(portfolioWealthConfirmations)
    .where(
      and(
        eq(portfolioWealthConfirmations.userId, owner),
        eq(portfolioWealthConfirmations.period, month),
      ),
    )
    .limit(1);
  if (row && row.observationRevision !== proof.revision)
    return { ...data.review, qualification: { status: "blocked" as const } };
  return {
    ...data.review,
    qualification: {
      status: row ? ("confirmed" as const) : ("ready" as const),
      revision: proof.revision,
    },
  };
}

export async function confirmWealthReview(
  month: string,
  expectedRevision: string,
  requestId?: string,
) {
  const owner = requireDataOwnerId(),
    today = todayInSaoPaulo();
  const write = () =>
    getDatabaseClient().transaction(
      async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${owner}),hashtext('achievement-wealth'))`,
        );
        const current = latestUsable(
          await observed(owner, month, requestId, tx),
          month,
          today,
        );
        if (!current || current.revision !== expectedRevision) return null;
        const [last] = await tx
          .select()
          .from(portfolioWealthConfirmations)
          .where(eq(portfolioWealthConfirmations.userId, owner))
          .orderBy(desc(portfolioWealthConfirmations.period))
          .limit(1);
        if (last && last.period >= month) {
          return last.period === month &&
            last.observationRevision === current.revision
            ? { status: "confirmed" as const, earned: false }
            : null;
        }

        const preceding = last
          ? (await observed(owner, last.period, requestId, tx)).proof
          : null;
        const earned = await tx
          .select({ code: accountAchievements.code })
          .from(accountAchievements)
          .where(eq(accountAchievements.userId, owner));
        const decision = evaluateWealthMilestones({
          owner,
          current: { ...current.observation, coverage: "verified-complete" },
          previous: !last
            ? { kind: "first-verification" }
            : preceding && preceding.revision === last.observationRevision
              ? {
                  kind: "prior",
                  observation: {
                    ...preceding.observation,
                    coverage: "verified-complete",
                  },
                }
              : { kind: "unknown" },
          earned: earned.map(({ code }) => code).filter(isWealthCode),
          evaluatedOn: today,
        });
        // The declared and verified current month remains a valid baseline if
        // there is a gap or the historical comparison cannot be made.
        await tx.insert(portfolioWealthConfirmations).values({
          userId: owner,
          period: month,
          observationRevision: current.revision,
        });
        const awards = decision.status === "eligible" ? decision.codes : [];
        if (awards.length && decision.status === "eligible") {
          await tx
            .insert(accountAchievements)
            .values(
              awards.map((code) => ({
                userId: owner,
                code,
                recognition: decision.recognition,
                deliveryKey: null,
              })),
            )
            .onConflictDoNothing();
        }
        return { status: "confirmed" as const, earned: awards.length > 0 };
      },
      { isolationLevel: "repeatable read" },
    );
  return retryWealthWrite(write);
}

async function retryWealthWrite<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    const retryable = (value: unknown) =>
      typeof value === "object" &&
      value !== null &&
      "code" in value &&
      (value.code === "40001" ||
        (value.code === "23505" &&
          "table" in value &&
          value.table === "portfolio_wealth_confirmations"));
    if (
      !retryable(error) &&
      !(error instanceof Error && retryable(error.cause))
    )
      throw error;
    // A concurrent same-owner confirmation may have committed while our
    // snapshot waited for the lock. Re-read the exact proof once.
    return write();
  }
}

/** Read the authenticated owner's documented InvestLab value without awarding. */
export async function readRecordedWealthProgress(
  owner: string,
): Promise<bigint | null> {
  if (!owner || getDataOwnerId() !== owner) return null;
  const today = todayInSaoPaulo();
  const { proof } = await getDatabaseClient().transaction(
    (tx) => observed(owner, null, undefined, tx, true, today),
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
  return proof ? recordedWealthTotal(owner, proof.observation, today) : null;
}

/** Reconcile documented InvestLab holdings without attestations or scope writes. */
export async function reconcileExistingWealthReviewForAchievements(
  owner: string,
  requestId?: string,
): Promise<{ earned: boolean }> {
  if (!owner || getDataOwnerId() !== owner) return { earned: false };
  const today = todayInSaoPaulo();
  return retryWealthWrite(() =>
    getDatabaseClient().transaction(
      async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${owner}),hashtext('achievement-wealth'))`,
        );
        const { review, proof } = await observed(
          owner,
          null,
          requestId,
          tx,
          true,
          today,
        );
        if (!proof || proof.observation.referenceDate > today)
          return { earned: false };
        const previousPeriod = review.availablePeriods[1];
        const preceding =
          previousPeriod && review.valuationMethodCoverage === "equivalent"
            ? (await observed(owner, previousPeriod, requestId, tx, true)).proof
            : null;
        const earned = await tx
          .select({ code: accountAchievements.code })
          .from(accountAchievements)
          .where(eq(accountAchievements.userId, owner));
        const awards = evaluateRecordedWealthMilestones({
          owner,
          current: { ...proof.observation, coverage: "verified-recorded" },
          previous: preceding
            ? { ...preceding.observation, coverage: "verified-recorded" }
            : null,
          earned: earned.map(({ code }) => code).filter(isWealthCode),
          evaluatedOn: today,
        });
        if (!awards.length) return { earned: false };

        const inserted = await tx
          .insert(accountAchievements)
          .values(
            awards.map(({ code, recognition }) => ({
              userId: owner,
              code,
              recognition,
              deliveryKey: null,
            })),
          )
          .onConflictDoNothing()
          .returning({ code: accountAchievements.code });
        return { earned: inserted.length > 0 };
      },
      { isolationLevel: "repeatable read" },
    ),
  );
}

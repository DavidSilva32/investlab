import { createHash } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { financialMonthCloseRepository } from "@/backend/repositories/financial-month-close.repository";
import { readFinancialSourceScope } from "@/backend/repositories/financial-source-scope.repository";
import { requireDataOwnerId } from "@/infrastructure/auth/data-owner-context";
import { getDatabaseClient } from "@/infrastructure/database/client";
import {
  financialEntries,
  financialEntryRelations,
  financialMonthReviewConfirmations,
  financialPaidEssentialReviews,
  financialRecurrences,
  financialStatementImportRows,
  financialStatementImports,
} from "@/infrastructure/database/schema";
import { lastDayOfReviewMonth } from "@/lib/finance-month-review";
import { isEndedReviewMonth } from "@/lib/monthly-review-proof";
import {
  deriveVerifiedExpenseLines,
  tallyConfirmedEssentialChoices,
  type BankReviewEvidence,
  type EssentialExpenseSelection,
  type MonthlyPaidEntry,
  type PaidEntryRelation,
  type PaidExpenseReview,
} from "@/lib/paid-essential-expense-review";
import { todayInSaoPaulo } from "@/lib/valuation-date";

type Database = ReturnType<typeof getDatabaseClient>;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

const blocked = (month: string, reason: string): PaidExpenseReview => ({
  status: "blocked",
  month,
  reason,
});

async function readPaidEssentialReview(
  db: Database | Transaction,
  owner: string,
  month: string,
  today: string,
): Promise<PaidExpenseReview> {
  if (!isEndedReviewMonth(month, today))
    return blocked(month, "Escolha um mês que já terminou.");
  const scope = await readFinancialSourceScope(db, owner, month);
  if (
    scope.declaration.state !== "saved" ||
    scope.declaration.outsideSources !== "none-known"
  )
    return blocked(
      month,
      "Confirme as fontes conhecidas. Se ainda há outra fonte, a cobertura do mês não está comprovada.",
    );
  const requiredBankAccounts = scope.sources
    .filter(({ kind }) => kind === "ACCOUNT")
    .map(({ label }) => label ?? "");
  const first = month + "-01";
  const last = lastDayOfReviewMonth(month);
  const bank = await db.execute<BankReviewEvidence>(sql`
    select r."accountAlias" as account, s.id as "statementId",
      array(
        select l."entryId" from ${financialStatementImportRows} l
        where l."userId" = ${owner} and l."importId" = s.id
        order by l."sourceRow"
      ) as "entryIds",
      not exists (
        select 1 from ${financialEntries} e
        where e."userId" = ${owner} and e.channel <> 'CARD'
          and lower(btrim(e."accountAlias")) = lower(btrim(r."accountAlias"))
          and e."actualDate" between ${first}::date and ${last}::date
          and e."updatedAt" > r."confirmedAt"
      ) as current
    from ${financialMonthReviewConfirmations} r
    join ${financialStatementImports} s on s.id = r."statementImportId"
      and s."userId" = ${owner} and s.source = 'ACCOUNT'
      and lower(btrim(s."accountAlias")) = lower(btrim(r."accountAlias"))
      and s."declaredStart" = ${first}::date and s."declaredEnd" = ${last}::date
    where r."userId" = ${owner} and r.month = ${month}
    order by r."accountAlias"
  `);
  const ledger = await db.execute<MonthlyPaidEntry & { updatedAt: string }>(sql`
    select id, kind, "accountAlias" as account, channel, "actualDate"::text as "paidOn",
      "actualAmount"::text as amount, description, "categoryId", "reviewStatus", "cardSettlementStatus",
      "updatedAt"::text as "updatedAt"
    from ${financialEntries}
    where "userId" = ${owner} and (
      "actualDate" between ${first}::date and ${last}::date or (
        kind = 'EXPENSE' and "actualDate" is null and "actualAmount" is not null
        and ("expectedDate" is null or "expectedDate" between ${first}::date and ${last}::date)
      )
    )
    order by id
  `);
  const relations = await db.execute<PaidEntryRelation>(sql`
    select r.kind, r."entryId", r."relatedEntryId"
    from ${financialEntryRelations} r
    where r."userId" = ${owner} and exists (
      select 1 from ${financialEntries} e
      where e."userId" = ${owner} and e.kind = 'EXPENSE'
        and e."actualDate" between ${first}::date and ${last}::date
        and (e.id = r."entryId" or e.id = r."relatedEntryId")
    )
    order by r.kind, r."entryId", r."relatedEntryId"
  `);
  const proof = deriveVerifiedExpenseLines({
    month,
    closedDeclaration: true,
    requiredBankAccounts,
    bankReviews: bank.rows,
    entries: ledger.rows,
    relations: relations.rows,
  });
  if (proof.status === "blocked") return blocked(month, proof.reason);
  const revision = createHash("sha256")
    .update(
      JSON.stringify([scope.revision, bank.rows, ledger.rows, relations.rows]),
    )
    .digest("hex");
  const [saved] = await db
    .select({
      revision: financialPaidEssentialReviews.evidenceRevision,
      choices: financialPaidEssentialReviews.choices,
    })
    .from(financialPaidEssentialReviews)
    .where(
      and(
        eq(financialPaidEssentialReviews.userId, owner),
        eq(financialPaidEssentialReviews.month, month),
      ),
    );
  const choices = saved?.revision === revision ? saved.choices : [];
  const confirmed =
    tallyConfirmedEssentialChoices(proof.rows, choices) !== null;
  return {
    month,
    status: "reviewable",
    revision,
    rows: proof.rows,
    choices: confirmed ? choices : [],
    confirmed,
  };
}

// The caller deciding a persistent award must hold the same owner/month finance
// locks across this read and its award write (use an existing transaction).
export async function loadConfirmedPaidEssentialMonth(
  db: Database | Transaction,
  owner: string,
  month: string,
  today: string,
): Promise<{ amountCents: bigint; revision: string } | null> {
  const review = await readPaidEssentialReview(db, owner, month, today);
  if (review.status !== "reviewable") return null;
  if (!review.confirmed) {
    const ids = review.rows.map(({ entryId }) => entryId);
    const { rows: historical } = await db.execute<{
      entryId: string;
      recurrenceId: string;
      createdAt: string;
      updatedAt: string;
    }>(sql`
      select ${financialEntries.id} as "entryId", r.id as "recurrenceId",
        (r."createdAt" at time zone 'UTC')::text as "createdAt",
        (r."updatedAt" at time zone 'UTC')::text as "updatedAt"
      from ${financialEntries}
      join ${financialRecurrences} r
        on r.id = ${financialEntries.recurrenceId} and r."userId" = ${financialEntries.userId}
      where ${financialEntries.userId} = ${owner}
        and ${inArray(financialEntries.id, ids)}
        and ${financialEntries.kind} = 'EXPENSE' and r.kind = 'EXPENSE'
        and r.essential is true
        and (r."createdAt" at time zone 'America/Sao_Paulo')::date <= ${financialEntries.actualDate}
        and (r."updatedAt" at time zone 'America/Sao_Paulo')::date <= ${financialEntries.actualDate}
      order by ${financialEntries.id}
    `);
    // Every paid expense still in the verified scope needs its own historical
    // positive classification. A recurring plan is never payment evidence.
    const covered = new Set(historical.map(({ entryId }) => entryId));
    if (covered.size !== ids.length || !ids.every((id) => covered.has(id)))
      return null;
    return {
      amountCents: review.rows.reduce(
        (sum, { netPaidCents }) => sum + BigInt(netPaidCents),
        0n,
      ),
      revision: createHash("sha256")
        .update(
          JSON.stringify([
            "historical-essential-recurrence-v1",
            review.revision,
            historical,
          ]),
        )
        .digest("hex"),
    };
  }
  const amountCents = tallyConfirmedEssentialChoices(
    review.rows,
    review.choices,
  );
  return amountCents !== null && amountCents > 0n
    ? {
        amountCents,
        revision: createHash("sha256")
          .update(JSON.stringify([review.revision, review.choices]))
          .digest("hex"),
      }
    : null;
}

async function underFinanceLock<T>(
  month: string,
  read: (tx: Transaction, owner: string) => Promise<T>,
) {
  const owner = requireDataOwnerId();
  return getDatabaseClient().transaction(async (tx) => {
    await financialMonthCloseRepository.acquireFinancialWriteLock(tx, owner);
    await financialMonthCloseRepository.acquireMonthLocks(tx, owner, [month]);
    return read(tx, owner);
  });
}

export function getPaidEssentialReview(month: string) {
  return underFinanceLock(month, (tx, owner) =>
    readPaidEssentialReview(tx, owner, month, todayInSaoPaulo()),
  );
}

export function confirmPaidEssentialReview(
  month: string,
  expectedRevision: string,
  selected: EssentialExpenseSelection[],
) {
  return underFinanceLock(month, async (tx, owner) => {
    const review = await readPaidEssentialReview(
      tx,
      owner,
      month,
      todayInSaoPaulo(),
    );
    if (review.status === "blocked") return review;
    if (
      review.revision !== expectedRevision ||
      tallyConfirmedEssentialChoices(review.rows, selected) === null
    )
      return null;
    const choices = [...selected].sort((a, b) =>
      a.entryId.localeCompare(b.entryId),
    );
    await tx
      .insert(financialPaidEssentialReviews)
      .values({
        userId: owner,
        month,
        evidenceRevision: review.revision,
        choices,
      })
      .onConflictDoUpdate({
        target: [
          financialPaidEssentialReviews.userId,
          financialPaidEssentialReviews.month,
        ],
        set: {
          evidenceRevision: review.revision,
          choices,
          confirmedAt: sql`clock_timestamp()`,
        },
        setWhere: sql`${financialPaidEssentialReviews.evidenceRevision} is distinct from excluded."evidenceRevision"
          or ${financialPaidEssentialReviews.choices} is distinct from excluded.choices`,
      });
    return { ...review, choices, confirmed: true };
  });
}

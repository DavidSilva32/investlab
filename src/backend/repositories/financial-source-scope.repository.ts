import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { financialMonthCloseRepository } from "@/backend/repositories/financial-month-close.repository";
import { requireDataOwnerId } from "@/infrastructure/auth/data-owner-context";
import { getDatabaseClient } from "@/infrastructure/database/client";
import {
  financialEntries,
  financialMonthReviewConfirmations,
  financialMonthScopeDeclarations,
  financialStatementImports,
} from "@/infrastructure/database/schema";
import { lastDayOfReviewMonth } from "@/lib/finance-month-review";
import type {
  FinancialSourceScope,
  OutsideSources,
  ScopeSource,
} from "@/lib/financial-source-scope";

type Database = ReturnType<typeof getDatabaseClient>;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

async function loadScopeSources(
  db: Database | Transaction,
  owner: string,
  month: string,
): Promise<ScopeSource[]> {
  const start = month + "-01";
  const end = lastDayOfReviewMonth(month);
  // No archive/active registry: include observed sources even without rows in the selected month.
  const { rows } = await db.execute<{
    kind: ScopeSource["kind"];
    label: string | null;
    declared_period: boolean;
    review_recorded: boolean;
  }>(sql`
    with observations as (
      select source as kind, nullif(btrim("accountAlias"), '') as label,
        coalesce("declaredStart" = ${start}::date and "declaredEnd" = ${end}::date, false) as declared_period
      from ${financialStatementImports}
      where "userId" = ${owner}
      union all
      select case when channel = 'CARD' then 'CARD' else 'ACCOUNT' end,
        nullif(btrim("accountAlias"), ''), false
      from ${financialEntries}
      where "userId" = ${owner} and "actualDate" is not null
        and (channel in ('ACCOUNT', 'CARD') or nullif(btrim("accountAlias"), '') is not null)
    ), combined as (
      select kind, lower(label) as alias_key, min(label) as label, bool_or(declared_period) as declared_period
      from observations
      group by kind, lower(label)
    )
    select c.kind, c.label, c.declared_period, (
      c.kind = 'ACCOUNT' and exists (
        select 1 from ${financialMonthReviewConfirmations} r
        join ${financialStatementImports} s on s.id = r."statementImportId" and s."userId" = r."userId"
        where r."userId" = ${owner} and r.month = ${month} and s.source = 'ACCOUNT'
          and lower(btrim(r."accountAlias")) = c.alias_key and lower(btrim(s."accountAlias")) = c.alias_key
          and s."declaredStart" = ${start}::date and s."declaredEnd" = ${end}::date
      )
    ) as review_recorded
    from combined c
    order by c.kind, c.alias_key nulls last
  `);
  return rows.map(
    ({ kind, label, declared_period, review_recorded }): ScopeSource => ({
      kind,
      label,
      status:
        kind === "CARD"
          ? "card-proof-unavailable"
          : !label
            ? "unidentified"
            : review_recorded
              ? "review-recorded"
              : declared_period
                ? "statement-needs-review"
                : "statement-missing",
    }),
  );
}

function sourceRevision(sources: ScopeSource[]) {
  // This digest is a revision of the visible list, not a statement hash or proof.
  return createHash("sha256").update(JSON.stringify(sources)).digest("hex");
}

export async function loadFinancialSourceScope(
  month: string,
): Promise<FinancialSourceScope> {
  return readFinancialSourceScope(
    getDatabaseClient(),
    requireDataOwnerId(),
    month,
  );
}

export async function readFinancialSourceScope(
  db: Database | Transaction,
  owner: string,
  month: string,
): Promise<FinancialSourceScope> {
  const [sources, previous] = await Promise.all([
    loadScopeSources(db, owner, month),
    db
      .select()
      .from(financialMonthScopeDeclarations)
      .where(
        and(
          eq(financialMonthScopeDeclarations.userId, owner),
          eq(financialMonthScopeDeclarations.month, month),
        ),
      )
      .limit(1),
  ]);
  const revision = sourceRevision(sources);
  const row = previous[0];
  return {
    month,
    sources,
    revision,
    declaration: !row
      ? { state: "absent" }
      : row.scopeRevision !== revision
        ? { state: "stale" }
        : { state: "saved", outsideSources: row.outsideSources },
  };
}

export async function declareFinancialSourceScope(
  month: string,
  expectedRevision: string,
  outsideSources: OutsideSources,
): Promise<FinancialSourceScope | null> {
  const owner = requireDataOwnerId();
  return getDatabaseClient().transaction(async (tx) => {
    await financialMonthCloseRepository.acquireFinancialWriteLock(tx, owner);
    await financialMonthCloseRepository.acquireMonthLocks(tx, owner, [month]);
    const sources = await loadScopeSources(tx, owner, month);
    const revision = sourceRevision(sources);
    if (expectedRevision !== revision) return null;
    await tx
      .insert(financialMonthScopeDeclarations)
      .values({ userId: owner, month, scopeRevision: revision, outsideSources })
      .onConflictDoUpdate({
        target: [
          financialMonthScopeDeclarations.userId,
          financialMonthScopeDeclarations.month,
        ],
        set: {
          scopeRevision: revision,
          outsideSources,
          declaredAt: sql`now()`,
        },
        setWhere: sql`${financialMonthScopeDeclarations.scopeRevision} is distinct from ${revision} or
          ${financialMonthScopeDeclarations.outsideSources} is distinct from ${outsideSources}`,
      });
    return {
      month,
      sources,
      revision,
      declaration: { state: "saved", outsideSources },
    };
  });
}

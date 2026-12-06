import { and, eq, gte, lte, ne, sql } from "drizzle-orm";
import { financialMonthCloseRepository } from "@/backend/repositories/financial-month-close.repository";
import { defaultMapping } from "@/backend/services/financial-statement-import.service";
import {
  parseStatementFile,
  parseStatementRows,
} from "@/backend/services/financial-statement-import-parser";
import { getDatabaseClient } from "@/infrastructure/database/client";
import { requireDataOwnerId } from "@/infrastructure/auth/data-owner-context";
import {
  accountAchievements,
  financialEntries,
  financialMonthReviewConfirmations,
  financialStatementImportRows,
  financialStatementImports,
} from "@/infrastructure/database/schema";
import {
  blockedReview,
  isEndedReviewMonth,
  verifyMonthReviewProof,
  type FinanceReviewResult,
} from "@/lib/monthly-review-proof";
import { lastDayOfReviewMonth } from "@/lib/finance-month-review";
import { todayInSaoPaulo } from "@/lib/valuation-date";

const openMonth = "Só é possível confirmar um mês que já terminou.";
const missingImport =
  "Importe o extrato completo desta conta em Finanças, com o período declarado, para continuar.";
const aliasKey = (
  column:
    | typeof financialEntries.accountAlias
    | typeof financialStatementImports.accountAlias
    | typeof financialMonthReviewConfirmations.accountAlias,
) => sql<string>`lower(btrim(${column}))`;

export class FinancialMonthReviewRepository {
  async status(month: string, account?: string): Promise<FinanceReviewResult> {
    if (!isEndedReviewMonth(month, todayInSaoPaulo()))
      return blockedReview(openMonth);
    const owner = requireDataOwnerId();
    const db = getDatabaseClient();
    if (account) {
      const [previous] = await db
        .select({ account: financialMonthReviewConfirmations.accountAlias })
        .from(financialMonthReviewConfirmations)
        .innerJoin(
          financialStatementImports,
          and(
            eq(
              financialMonthReviewConfirmations.statementImportId,
              financialStatementImports.id,
            ),
            eq(financialStatementImports.userId, owner),
            eq(financialStatementImports.source, "ACCOUNT"),
            eq(
              aliasKey(financialStatementImports.accountAlias),
              sql`lower(btrim(${account}))`,
            ),
            eq(financialStatementImports.declaredStart, month + "-01"),
            eq(
              financialStatementImports.declaredEnd,
              lastDayOfReviewMonth(month),
            ),
          ),
        )
        .where(
          and(
            eq(financialMonthReviewConfirmations.userId, owner),
            eq(financialMonthReviewConfirmations.month, month),
            eq(
              aliasKey(financialMonthReviewConfirmations.accountAlias),
              sql`lower(btrim(${account}))`,
            ),
            sql`not exists (
              select 1 from ${financialEntries} e
              where e."userId" = ${owner} and e.channel <> 'CARD'
                and lower(btrim(e."accountAlias")) = lower(btrim(${account}))
                and e."actualDate" between ${month + "-01"}::date and ${lastDayOfReviewMonth(month)}::date
                and (e."updatedAt" > ${financialMonthReviewConfirmations.confirmedAt}
                  or not exists (
                    select 1 from ${financialStatementImportRows} l
                    where l."userId" = ${owner} and l."importId" = ${financialMonthReviewConfirmations.statementImportId}
                      and l."entryId" = e.id
                  ))
            ) and not exists (
              select 1 from ${financialStatementImportRows} l
              left join ${financialEntries} e on e."userId" = ${owner} and e.id = l."entryId"
                and e.channel <> 'CARD' and lower(btrim(e."accountAlias")) = lower(btrim(${account}))
                and e."actualDate" between ${month + "-01"}::date and ${lastDayOfReviewMonth(month)}::date
              where l."userId" = ${owner} and l."importId" = ${financialMonthReviewConfirmations.statementImportId}
                and e.id is null
            )`,
          ),
        );
      if (previous) return { status: "confirmed", account: previous.account };
    }
    const accounts = await db
      .selectDistinct({ account: financialStatementImports.accountAlias })
      .from(financialStatementImports)
      .where(
        and(
          eq(financialStatementImports.userId, owner),
          eq(financialStatementImports.source, "ACCOUNT"),
          account
            ? eq(
                aliasKey(financialStatementImports.accountAlias),
                sql`lower(btrim(${account}))`,
              )
            : undefined,
          eq(financialStatementImports.declaredStart, month + "-01"),
          eq(
            financialStatementImports.declaredEnd,
            lastDayOfReviewMonth(month),
          ),
        ),
      )
      .orderBy(financialStatementImports.accountAlias);
    const eligible = accounts.flatMap(({ account }) =>
      account?.trim() ? [account] : [],
    );
    return eligible.length
      ? {
          status: "ready",
          ...(account ? { account: eligible[0] } : {}),
        }
      : blockedReview(missingImport);
  }

  async confirm(input: {
    month: string;
    account: string;
    openingBalance: string;
    closingBalance: string;
    statement: { name: string; buffer: Buffer };
  }): Promise<FinanceReviewResult> {
    const { month, account } = input;
    if (!isEndedReviewMonth(month, todayInSaoPaulo()))
      return blockedReview(openMonth);
    const owner = requireDataOwnerId();
    let file: ReturnType<typeof parseStatementFile>;
    let rows: ReturnType<typeof parseStatementRows>;
    try {
      file = parseStatementFile(input.statement.name, input.statement.buffer);
      rows = parseStatementRows(
        file.rows,
        defaultMapping(file.headers, file.rows),
      );
    } catch {
      return blockedReview(
        "Não foi possível reler o extrato original. Escolha um arquivo CSV, XLS ou XLSX compatível.",
      );
    }
    const start = month + "-01";
    const end = lastDayOfReviewMonth(month);
    return getDatabaseClient().transaction(async (tx) => {
      // Same locks/order as finance writes, including imports, linking, and edits.
      await financialMonthCloseRepository.acquireFinancialWriteLock(tx, owner);
      await financialMonthCloseRepository.acquireMonthLocks(tx, owner, [month]);
      const [statement] = await tx
        .select({
          id: financialStatementImports.id,
          account: financialStatementImports.accountAlias,
        })
        .from(financialStatementImports)
        .where(
          and(
            eq(financialStatementImports.userId, owner),
            eq(financialStatementImports.fileHash, file.hash),
            eq(financialStatementImports.source, "ACCOUNT"),
            eq(
              aliasKey(financialStatementImports.accountAlias),
              sql`lower(btrim(${account}))`,
            ),
          ),
        );
      if (!statement || !statement.account)
        return blockedReview(
          "Esse arquivo ainda não foi importado para a conta selecionada. Abra o importador de Finanças e complete a importação primeiro.",
        );
      const links = await tx
        .select({
          sourceRow: financialStatementImportRows.sourceRow,
          entryId: financialStatementImportRows.entryId,
        })
        .from(financialStatementImportRows)
        .where(
          and(
            eq(financialStatementImportRows.userId, owner),
            eq(financialStatementImportRows.importId, statement.id),
          ),
        );
      const ledger = await tx
        .select({
          id: financialEntries.id,
          kind: financialEntries.kind,
          actualDate: financialEntries.actualDate,
          actualAmount: financialEntries.actualAmount,
          reviewStatus: financialEntries.reviewStatus,
        })
        .from(financialEntries)
        .where(
          and(
            eq(financialEntries.userId, owner),
            eq(
              aliasKey(financialEntries.accountAlias),
              sql`lower(btrim(${account}))`,
            ),
            ne(financialEntries.channel, "CARD"),
            gte(financialEntries.actualDate, start),
            lte(financialEntries.actualDate, end),
          ),
        );
      const proof = verifyMonthReviewProof({
        ...input,
        period: file.declaredPeriod,
        rows,
        links,
        ledger,
      });
      if (proof.status !== "ready") return proof;
      const [existing] = await tx
        .select({
          account: financialMonthReviewConfirmations.accountAlias,
          statement: financialMonthReviewConfirmations.statementImportId,
          ledgerChanged: sql<boolean>`exists (
            select 1 from ${financialEntries} e
            where e."userId" = ${owner} and e.channel <> 'CARD'
              and lower(btrim(e."accountAlias")) = lower(btrim(${account}))
              and e."actualDate" between ${start}::date and ${end}::date
              and e."updatedAt" > ${financialMonthReviewConfirmations.confirmedAt}
          )`,
        })
        .from(financialMonthReviewConfirmations)
        .where(
          and(
            eq(financialMonthReviewConfirmations.userId, owner),
            eq(financialMonthReviewConfirmations.month, month),
            eq(
              aliasKey(financialMonthReviewConfirmations.accountAlias),
              sql`lower(btrim(${account}))`,
            ),
          ),
        );
      if (existing) {
        if (existing.statement !== statement.id || existing.ledgerChanged) {
          // Refresh stale evidence only after a new full proof; exact retries are no-ops.
          await tx
            .update(financialMonthReviewConfirmations)
            .set({
              statementImportId: statement.id,
              confirmedAt: sql`clock_timestamp()`,
            })
            .where(
              and(
                eq(financialMonthReviewConfirmations.userId, owner),
                eq(financialMonthReviewConfirmations.month, month),
                eq(
                  financialMonthReviewConfirmations.accountAlias,
                  existing.account,
                ),
              ),
            );
        }
        return { status: "confirmed", account: existing.account };
      }
      const [marker] = await tx
        .insert(financialMonthReviewConfirmations)
        .values({
          userId: owner,
          month,
          accountAlias: statement.account,
          statementImportId: statement.id,
        })
        .onConflictDoNothing()
        .returning({ account: financialMonthReviewConfirmations.accountAlias });
      if (marker)
        await tx
          .insert(accountAchievements)
          .values({
            userId: owner,
            code: "first-month-reviewed",
            recognition: "first-verified",
          })
          .onConflictDoNothing();
      return { status: "confirmed", account: statement.account };
    });
  }
}
export const financialMonthReviewRepository =
  new FinancialMonthReviewRepository();

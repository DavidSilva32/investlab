import { and, desc, eq, exists, gte, lt, lte, or } from "drizzle-orm";
import { requireDataOwnerId } from "@/infrastructure/auth/data-owner-context";
import { getDatabaseClient } from "@/infrastructure/database/client";
import {
  b3ProventoItems,
  financialEntries,
  financialStatementImportRows,
  financialStatementImports,
  imports,
  movementItems,
  positionSnapshots,
  tradingItems,
} from "@/infrastructure/database/schema";

export async function loadFinanceImportEvidence(
  month: string,
  nextMonth: string,
) {
  const owner = requireDataOwnerId();
  const db = getDatabaseClient();
  const from = month + "-01";
  const until = nextMonth + "-01";
  const statementRows = financialStatementImportRows;
  const statements = financialStatementImports;
  const entries = financialEntries;
  const [bank, b3] = await Promise.all([
    db
      .select({ confirmedAt: statementRows.createdAt })
      .from(statementRows)
      .innerJoin(statements, eq(statements.id, statementRows.importId))
      .innerJoin(entries, eq(entries.id, statementRows.entryId))
      .where(
        and(
          eq(statementRows.userId, owner),
          eq(statements.userId, owner),
          eq(entries.userId, owner),
          eq(statements.source, "ACCOUNT"),
          eq(entries.channel, "ACCOUNT"),
          // Both new rows are inserted in the same database transaction. Links
          // to an old entry are not evidence that the file added that movement.
          eq(entries.createdAt, statementRows.createdAt),
          // A later edit or a date outside the parsed range doesn't prove
          // the file contained records for the month currently being viewed.
          eq(entries.updatedAt, entries.createdAt),
          gte(entries.actualDate, statements.coverageStart),
          lte(entries.actualDate, statements.coverageEnd),
          gte(entries.actualDate, from),
          lt(entries.actualDate, until),
        ),
      )
      .orderBy(desc(statementRows.createdAt))
      .limit(1),
    db
      .select({ confirmedAt: imports.createdAt })
      .from(imports)
      .where(
        and(
          eq(imports.userId, owner),
          eq(imports.origin, "B3"),
          eq(imports.status, "CONFIRMED"),
          // Require an actual stored record in the month, not a filename, a
          // preview, a duplicate-only import, or the date of confirmation.
          orEvidence(),
        ),
      )
      .orderBy(desc(imports.createdAt))
      .limit(1),
  ]);
  return {
    bank: bank[0]?.confirmedAt.toISOString() ?? null,
    b3: b3[0]?.confirmedAt.toISOString() ?? null,
  };

  function orEvidence() {
    return or(
      exists(
        db
          .select({ id: positionSnapshots.id })
          .from(positionSnapshots)
          .where(
            and(
              eq(positionSnapshots.importId, imports.id),
              eq(positionSnapshots.userId, owner),
              gte(positionSnapshots.referenceDate, from),
              lt(positionSnapshots.referenceDate, until),
            ),
          ),
      ),
      exists(
        db
          .select({ id: movementItems.id })
          .from(movementItems)
          .where(
            and(
              eq(movementItems.importId, imports.id),
              eq(movementItems.userId, owner),
              gte(movementItems.occurredAt, from),
              lt(movementItems.occurredAt, until),
            ),
          ),
      ),
      exists(
        db
          .select({ id: tradingItems.id })
          .from(tradingItems)
          .where(
            and(
              eq(tradingItems.importId, imports.id),
              eq(tradingItems.userId, owner),
              gte(tradingItems.tradingDate, from),
              lt(tradingItems.tradingDate, until),
            ),
          ),
      ),
      exists(
        db
          .select({ id: b3ProventoItems.id })
          .from(b3ProventoItems)
          .where(
            and(
              eq(b3ProventoItems.importId, imports.id),
              eq(b3ProventoItems.userId, owner),
              eq(b3ProventoItems.status, "RECEIVED"),
              gte(b3ProventoItems.paymentDate, from),
              lt(b3ProventoItems.paymentDate, until),
            ),
          ),
      ),
    );
  }
}

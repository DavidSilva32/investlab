import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";

import { getDatabaseClient } from "@/infrastructure/database/client";

// Longer than the 300-second request budget. Expired executions cannot
// update this record; cache writers also need their own lease check.
const leaseDuration = sql`interval '6 minutes'`;
const cvmStatements = "cvm-statements";
const brapiQuotes = "brapi-quotes";
type Source = typeof cvmStatements | typeof brapiQuotes;
type Timestamp = Date | string;
function normalizedTimestamp(value: Timestamp | null) {
  if (value === null) return null;
  return typeof value === "string" ? new Date(value) : value;
}

type RefreshOutcome =
  | { status: "COMPLETED"; recordSuccess?: false }
  | { status: "FAILED"; retryAfter: Date | null };

export class DataSourceRefreshRepository {
  async getCvmStatementsStatus() {
    return this.getStatus(cvmStatements);
  }

  async getBrapiQuotesStatus() {
    return this.getStatus(brapiQuotes);
  }

  private async getStatus(source: Source) {
    const result = await getDatabaseClient().execute<{
      status: "RUNNING" | "COMPLETED" | "FAILED" | "EXPIRED";
      startedAt: Timestamp;
      finishedAt: Timestamp | null;
      lastSucceededAt: Timestamp | null;
      retryAfter: Timestamp | null;
    }>(sql`
      SELECT CASE
          WHEN "status" = 'RUNNING' AND "leaseExpiresAt" <= clock_timestamp()
            THEN 'EXPIRED'
          ELSE "status" END AS status,
        "startedAt", "finishedAt", "lastSucceededAt", "retryAfter"
      FROM "data_source_refresh_leases"
      WHERE "source" = ${source}
    `);
    const row = result.rows[0];
    if (!row) return null;
    return {
      status: row.status,
      startedAt: normalizedTimestamp(row.startedAt),
      finishedAt: normalizedTimestamp(row.finishedAt),
      lastSucceededAt: normalizedTimestamp(row.lastSucceededAt),
      retryAfter: normalizedTimestamp(row.retryAfter),
    };
  }

  async claimCvmStatements(
    database: Pick<
      ReturnType<typeof getDatabaseClient>,
      "execute"
    > = getDatabaseClient(),
  ): Promise<string | null> {
    return this.claim(cvmStatements, database);
  }

  async claimBrapiQuotes() {
    return this.claim(brapiQuotes, getDatabaseClient());
  }

  private async claim(
    source: Source,
    database: Pick<ReturnType<typeof getDatabaseClient>, "execute">,
  ): Promise<string | null> {
    const token = randomUUID();
    // One row per source. PostgreSQL rechecks the conflict predicate after
    // waiting for a competing writer, so both requests cannot be admitted.
    const result = await database.execute<{ token: string }>(sql`
      INSERT INTO "data_source_refresh_leases" AS lease
        ("source", "status", "leaseToken", "leaseExpiresAt", "startedAt")
      VALUES (${source}, 'RUNNING', ${token},
        clock_timestamp() + ${leaseDuration}, clock_timestamp())
      ON CONFLICT ("source") DO UPDATE SET
        "status" = 'RUNNING',
        "leaseToken" = EXCLUDED."leaseToken",
        "leaseExpiresAt" = clock_timestamp() + ${leaseDuration},
        "startedAt" = clock_timestamp(),
        "finishedAt" = NULL,
        "retryAfter" = NULL
      WHERE
        (lease."status" <> 'RUNNING' OR lease."leaseExpiresAt" <= clock_timestamp())
        AND (lease."retryAfter" IS NULL OR lease."retryAfter" <= clock_timestamp())
      RETURNING "leaseToken" AS token
    `);
    return result.rows[0]?.token ?? null;
  }

  async finishCvmStatements(token: string, outcome: RefreshOutcome) {
    return this.finish(cvmStatements, token, outcome);
  }

  async finishBrapiQuotes(token: string, outcome: RefreshOutcome) {
    return this.finish(brapiQuotes, token, outcome);
  }

  private async finish(source: Source, token: string, outcome: RefreshOutcome) {
    const retryAfter =
      outcome.status === "FAILED"
        ? (outcome.retryAfter?.toISOString() ?? null)
        : null;
    const recordSuccess =
      outcome.status === "COMPLETED" && outcome.recordSuccess !== false;
    const result = await getDatabaseClient().execute<{ token: string }>(sql`
      UPDATE "data_source_refresh_leases"
      SET "status" = ${outcome.status},
        "finishedAt" = clock_timestamp(),
        "lastSucceededAt" = CASE WHEN ${recordSuccess}
          THEN clock_timestamp() ELSE "lastSucceededAt" END,
        "retryAfter" = ${retryAfter}::timestamptz
      WHERE "source" = ${source} AND "status" = 'RUNNING'
        AND "leaseToken" = ${token} AND "leaseExpiresAt" > clock_timestamp()
      RETURNING "leaseToken" AS token
    `);
    return result.rows.length === 1;
  }
}

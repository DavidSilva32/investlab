/** Opt-in disposable PostgreSQL, never pass a non-local URL. */
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  confirmPaidEssentialReview,
  getPaidEssentialReview,
  loadConfirmedPaidEssentialMonth,
} from "@/backend/repositories/financial-paid-essential.repository";
import {
  declareFinancialSourceScope,
  loadFinancialSourceScope,
} from "@/backend/repositories/financial-source-scope.repository";
import { financialMonthReviewRepository } from "@/backend/repositories/financial-month-review.repository";
import { parseStatementFile } from "@/backend/services/financial-statement-import-parser";
import { getDatabaseClient } from "@/infrastructure/database/client";
import { runWithDataOwner } from "@/infrastructure/auth/data-owner-context";

const dbUrl = process.env.TEST_FINANCE_REVIEW_POSTGRES_URL;
if (dbUrl) {
  const url = new URL(dbUrl);
  if (url.hostname !== "127.0.0.1" || url.pathname !== "/investlab_review_test")
    throw Error("Use o PostgreSQL local descartável.");
}
const month = "2026-11";
const account = "Conta bancária fictícia";
const today = "2026-12-06";
const statement = {
  name: "extrato-ficticio.csv",
  buffer: Buffer.from(
    "Extrato da conta\nPeríodo;01/11/2026 a 30/11/2026\nData;Descrição;Valor\n15/11/2026;Mercado fictício;-35,00",
  ),
};
let pool: Pool;

async function seed() {
  const owner = randomUUID(),
    category = randomUUID(),
    entry = randomUUID(),
    sourceId = randomUUID();
  await pool.query("INSERT INTO auth_users(id,name,email) VALUES ($1,$1,$1)", [
    owner,
  ]);
  await pool.query(
    'INSERT INTO financial_categories(id,"userId",kind,name) VALUES ($1,$2,$3,$4)',
    [category, owner, "EXPENSE", "Categoria fictícia"],
  );
  const addExpense = (date: string, channel: string, alias: string | null) =>
    pool.query(
      'INSERT INTO financial_entries("userId","categoryId",kind,description,channel,"accountAlias","actualAmount","actualDate") VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
      [
        owner,
        category,
        "EXPENSE",
        "Despesa fictícia",
        channel,
        alias,
        "10.00",
        date,
      ],
    );
  await addExpense("2026-10-14", "CARD", "Cartão conhecido");
  await pool.query(
    'INSERT INTO financial_entries(id,"userId","categoryId",kind,description,channel,"accountAlias","actualAmount","actualDate") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
    [
      entry,
      owner,
      category,
      "EXPENSE",
      "Mercado fictício",
      "ACCOUNT",
      account,
      "35.00",
      "2026-11-15",
    ],
  );
  const parsed = parseStatementFile(statement.name, statement.buffer);
  await pool.query(
    'INSERT INTO financial_statement_imports(id,"userId","fileHash",source,"accountAlias","declaredStart","declaredEnd") VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [
      sourceId,
      owner,
      parsed.hash,
      "ACCOUNT",
      account,
      "2026-11-01",
      "2026-11-30",
    ],
  );
  await pool.query(
    'INSERT INTO financial_statement_import_rows("userId","importId","sourceRow","entryId") VALUES ($1,$2,$3,$4)',
    [owner, sourceId, parsed.rows[0].sourceRow, entry],
  );
  const asOwner = <T>(fn: () => T) => runWithDataOwner(owner, fn);
  const prove = () =>
    asOwner(() =>
      financialMonthReviewRepository.confirm({
        month,
        account,
        openingBalance: "100,00",
        closingBalance: "65,00",
        statement,
      }),
    );
  return { owner, entry, asOwner, prove, addExpense };
}

async function markerTime(owner: string) {
  const result = await pool.query(
    'select "confirmedAt"::text as at from financial_month_review_confirmations where "userId"=$1',
    [owner],
  );
  return result.rows[0].at;
}
describe.skipIf(!dbUrl)(
  "paid expense classification on isolated PostgreSQL",
  () => {
    beforeAll(() => {
      process.env.DATABASE_URL_POOLED = dbUrl!;
      pool = new Pool({ connectionString: dbUrl });
    });
    afterAll(async () => {
      await pool?.end();
      await (
        globalThis as typeof globalThis & { investLabDatabasePool?: Pool }
      ).investLabDatabasePool?.end();
    });

    it("uses the verified paid ledger only when the owned recurrence was essential by its São Paulo payment date", async () => {
      const current = await seed();
      const foreign = await seed();
      await current.prove();
      const scope = await current.asOwner(() =>
        loadFinancialSourceScope(month),
      );
      await current.asOwner(() =>
        declareFinancialSourceScope(month, scope.revision, "none-known"),
      );
      const load = () =>
        loadConfirmedPaidEssentialMonth(
          getDatabaseClient(),
          current.owner,
          month,
          today,
        );
      async function configureRecurrence(
        owner: string,
        essential: boolean,
        when: string,
      ) {
        const id = randomUUID();
        await pool.query(
          `insert into financial_recurrences(id,"userId",description,amount,kind,frequency,"firstDueDate",essential,"createdAt","updatedAt")
           values ($1,$2,'synthetic',9999,'EXPENSE','MONTHLY','2026-10-01',$3,'2026-10-01T00:00:00Z',$4)`,
          [id, owner, essential, when],
        );
        await pool.query(
          'update financial_entries set "recurrenceId"=$1 where id=$2',
          [id, current.entry],
        );
        return id;
      }
      await expect(load()).resolves.toBeNull();
      await configureRecurrence(foreign.owner, true, "2026-11-15T00:00:00Z");
      await expect(load()).resolves.toBeNull();
      await configureRecurrence(current.owner, false, "2026-11-15T00:00:00Z");
      await expect(load()).resolves.toBeNull();
      const id = await configureRecurrence(
        current.owner,
        true,
        "2026-11-16T03:00:00Z",
      );
      await expect(load()).resolves.toBeNull();
      await pool.query(
        'update financial_recurrences set "updatedAt"=$1 where id=$2',
        ["2026-11-16T02:59:59Z", id],
      );
      await expect(load()).resolves.toMatchObject({
        amountCents: 3500n,
        revision: expect.stringMatching(/^[a-f0-9]{64}$/),
      });
    });

    it("binds explicit choices to current linked evidence, not mere card presence or another owner", async () => {
      const current = await seed();
      const other = await seed();
      await expect(
        current.asOwner(() => getPaidEssentialReview(month)),
      ).resolves.toMatchObject({ status: "blocked" });
      await expect(current.prove()).resolves.toMatchObject({
        status: "confirmed",
      });
      const scope = await current.asOwner(() =>
        loadFinancialSourceScope(month),
      );
      expect(scope.sources).toEqual(
        expect.arrayContaining([expect.objectContaining({ kind: "CARD" })]),
      );
      await current.asOwner(() =>
        declareFinancialSourceScope(month, scope.revision, "reported"),
      );
      await expect(
        current.asOwner(() => getPaidEssentialReview(month)),
      ).resolves.toMatchObject({ status: "blocked" });
      await current.asOwner(() =>
        declareFinancialSourceScope(month, scope.revision, "none-known"),
      );
      const review = await current.asOwner(() => getPaidEssentialReview(month));
      if (review.status !== "reviewable") throw Error(review.reason);
      expect(review.rows).toMatchObject([
        { entryId: current.entry, netPaidCents: "3500" },
      ]);
      await expect(
        current.asOwner(() =>
          confirmPaidEssentialReview(month, review.revision, [
            { entryId: other.entry, classification: "essential" },
          ]),
        ),
      ).resolves.toBeNull();
      await expect(
        current.asOwner(() =>
          confirmPaidEssentialReview(month, review.revision, [
            { entryId: current.entry, classification: "essential" },
          ]),
        ),
      ).resolves.toMatchObject({ confirmed: true });
      const evidence = () =>
        loadConfirmedPaidEssentialMonth(
          getDatabaseClient(),
          current.owner,
          month,
          today,
        );
      const durable = await evidence();
      expect(durable).toMatchObject({
        amountCents: 3500n,
        revision: expect.stringMatching(/^[a-f0-9]{64}$/),
      });
      await expect(
        loadConfirmedPaidEssentialMonth(
          getDatabaseClient(),
          other.owner,
          month,
          today,
        ),
      ).resolves.toBeNull();
      const original = await markerTime(current.owner);
      await current.prove();
      expect(await markerTime(current.owner)).toBe(original);
      expect(await evidence()).toEqual(durable);
      await pool.query(
        'UPDATE financial_entries SET description=$1,"updatedAt"=clock_timestamp() where id=$2',
        ["Mercado revisto", current.entry],
      );
      await expect(evidence()).resolves.toBeNull();
      await current.prove();
      expect(await markerTime(current.owner)).not.toBe(original);
      expect(await evidence()).toBeNull();
      const refreshed = await current.asOwner(() =>
        getPaidEssentialReview(month),
      );
      expect(refreshed).toMatchObject({
        status: "reviewable",
        confirmed: false,
      });
      if (refreshed.status !== "reviewable") throw Error(refreshed.reason);
      expect(refreshed.revision).not.toBe(review.revision);
      await current.asOwner(() =>
        confirmPaidEssentialReview(month, refreshed.revision, [
          { entryId: current.entry, classification: "essential" },
        ]),
      );
      await expect(evidence()).resolves.toMatchObject({ amountCents: 3500n });
      await current.addExpense("2026-11-17", "CARD", "Cartão conhecido");
      await expect(
        current.asOwner(() => getPaidEssentialReview(month)),
      ).resolves.toMatchObject({
        status: "blocked",
        reason: expect.stringMatching(/cartão/),
      });
      expect(await evidence()).toBeNull();
    });
  },
);

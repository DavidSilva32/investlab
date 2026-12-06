/** Opt-in integration test; use an empty PostgreSQL database on localhost. */
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { financialMonthReviewRepository } from "@/backend/repositories/financial-month-review.repository";
import {
  confirmPaidEssentialReview,
  getPaidEssentialReview,
} from "@/backend/repositories/financial-paid-essential.repository";
import {
  declareFinancialSourceScope,
  loadFinancialSourceScope,
} from "@/backend/repositories/financial-source-scope.repository";
import { reserveVerifiedAwardRepository } from "@/backend/repositories/reserve-verified-award.repository";
import { reserveAchievementRepository } from "@/backend/repositories/reserve-achievement.repository";
import { parseStatementFile } from "@/backend/services/financial-statement-import-parser";
import { runWithDataOwner } from "@/infrastructure/auth/data-owner-context";
import { lastDayOfReviewMonth } from "@/lib/finance-month-review";

vi.mock("@/lib/valuation-date", async (load) => ({
  ...(await load<typeof import("@/lib/valuation-date")>()),
  todayInSaoPaulo: () => "2026-12-15",
}));

const dbUrl = process.env.TEST_FINANCE_REVIEW_POSTGRES_URL;
if (dbUrl) {
  const url = new URL(dbUrl);
  if (url.hostname !== "127.0.0.1" || url.pathname !== "/investlab_review_test")
    throw Error("Use o PostgreSQL local descartável.");
}
let pool: Pool;
const account = "Conta bancária fictícia";
const months = ["2026-09", "2026-10", "2026-11"] as const;
const paymentCents = [3500, 4200, 4800];
const money = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

async function seed() {
  const owner = randomUUID();
  const category = randomUUID();
  const objective = randomUUID();
  await pool.query("INSERT INTO auth_users(id,name,email) VALUES ($1,$1,$1)", [
    owner,
  ]);
  await pool.query(
    'INSERT INTO financial_categories(id,"userId",kind,name) VALUES ($1,$2,$3,$4)',
    [category, owner, "EXPENSE", "Categoria fictícia"],
  );
  await pool.query(
    'INSERT INTO portfolio_objectives(id,"userId",kind,name) VALUES ($1,$2,$3,$4)',
    [objective, owner, "RESERVE", "Reserva fictícia"],
  );
  // A card known from earlier periods is not itself a hole in these months.
  await pool.query(
    'INSERT INTO financial_entries("userId","categoryId",kind,description,channel,"accountAlias","actualAmount","actualDate") VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
    [
      owner,
      category,
      "EXPENSE",
      "Despesa fora do período",
      "CARD",
      "Cartão conhecido",
      "10.00",
      "2026-08-14",
    ],
  );
  const entries = new Map<
    string,
    {
      entry: string;
      closing: string;
      statement: { name: string; buffer: Buffer };
    }
  >();
  for (const [index, month] of months.entries()) {
    const entry = randomUUID(),
      sourceId = randomUUID(),
      end = lastDayOfReviewMonth(month);
    const amount = paymentCents[index];
    const mm = month.slice(5),
      dd = end.slice(8);
    const description = "Mercado fictício";
    const statement = {
      name: "extrato-ficticio.csv",
      buffer: Buffer.from(
        [
          "Extrato da conta",
          `Período;01/${mm}/2026 a ${dd}/${mm}/2026`,
          "Data;Descrição;Valor",
          `15/${mm}/2026;${description};-${money(amount)}`,
        ].join("\n"),
      ),
    };
    const parsed = parseStatementFile(statement.name, statement.buffer);
    await pool.query(
      'INSERT INTO financial_entries(id,"userId","categoryId",kind,description,channel,"accountAlias","actualAmount","actualDate") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [
        entry,
        owner,
        category,
        "EXPENSE",
        description,
        "ACCOUNT",
        account,
        (amount / 100).toFixed(2),
        month + "-15",
      ],
    );
    await pool.query(
      'INSERT INTO financial_statement_imports(id,"userId","fileHash",source,"accountAlias","declaredStart","declaredEnd") VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [sourceId, owner, parsed.hash, "ACCOUNT", account, month + "-01", end],
    );
    await pool.query(
      'INSERT INTO financial_statement_import_rows("userId","importId","sourceRow","entryId") VALUES ($1,$2,$3,$4)',
      [owner, sourceId, parsed.rows[0].sourceRow, entry],
    );
    entries.set(month, { entry, closing: money(10000 - amount), statement });
  }

  const asOwner = <T>(fn: () => T) => runWithDataOwner(owner, fn);
  return {
    owner,
    asOwner,
    async prove(month: (typeof months)[number]) {
      const { entry, closing, statement } = entries.get(month)!;
      await asOwner(async () => {
        await expect(
          financialMonthReviewRepository.confirm({
            month,
            account,
            openingBalance: "100,00",
            closingBalance: closing,
            statement,
          }),
        ).resolves.toMatchObject({ status: "confirmed" });
        const scope = await loadFinancialSourceScope(month);
        await declareFinancialSourceScope(month, scope.revision, "none-known");
        const review = await getPaidEssentialReview(month);
        if (review.status !== "reviewable") throw Error(review.reason);
        await expect(
          confirmPaidEssentialReview(month, review.revision, [
            { entryId: entry, classification: "essential" },
          ]),
        ).resolves.toMatchObject({ confirmed: true });
      });
    },
    async record(amount: number, observedOn: string, recordedAt: string) {
      const batchId = randomUUID(),
        ref = randomUUID();
      await pool.query(
        'INSERT INTO portfolio_objective_reference_batches(id,"userId","observedOn","createdAt") VALUES ($1,$2,$3,$4)',
        [batchId, owner, observedOn, recordedAt],
      );
      await pool.query(
        'INSERT INTO portfolio_objective_balance_references(id,"userId","batchId","objectiveId","amountCents","createdAt") VALUES ($1,$2,$3,$4,$5,$6)',
        [ref, owner, batchId, objective, amount, recordedAt],
      );
      return ref;
    },
    async setGoal(expenses: string, targetMonths: number, changedAt: string) {
      await pool.query(
        'INSERT INTO emergency_reserve_settings(id,"userId","monthlyExpenses","targetMonths","updatedAt") VALUES ($1,$1,$2,$3,$4) ON CONFLICT (id) DO UPDATE SET "monthlyExpenses"=EXCLUDED."monthlyExpenses","targetMonths"=EXCLUDED."targetMonths","updatedAt"=EXCLUDED."updatedAt"',
        [owner, expenses, targetMonths, changedAt],
      );
    },
    verify: () => asOwner(() => reserveVerifiedAwardRepository.verify()),
    async awarded() {
      const rows = await pool.query(
        'SELECT recognition FROM account_achievements WHERE "userId"=$1 and code=$2',
        [owner, "reserve-lighthouse"],
      );
      return rows.rows;
    },
  };
}

describe.skipIf(!dbUrl)("Farol on isolated PostgreSQL", () => {
  beforeAll(() => {
    process.env.DATABASE_URL_POOLED = dbUrl!;
    pool = new Pool({ connectionString: dbUrl! });
  });
  afterAll(async () => {
    await pool?.end();
    await (
      globalThis as typeof globalThis & { investLabDatabasePool?: Pool }
    ).investLabDatabasePool?.end();
  });

  it("requires all 3 closed periods and grants only one legacy scene for concurrent verification", async () => {
    const current = await seed();
    const other = await seed();
    const receipt = await current.record(
      12500,
      "2026-12-01",
      "2026-12-01T12:00:00Z",
    );
    await current.prove(months[1]);
    await current.prove(months[2]);
    await expect(current.verify()).resolves.toEqual({
      status: "expenses-unverified",
    });
    const absent = await pool.query(
      'SELECT * FROM reserve_achievement_verification_anchors WHERE "userId"=$1',
      [current.owner],
    );
    expect(absent.rowCount).toBe(0);
    await current.prove(months[0]);
    const statuses = (await Promise.all([current.verify(), current.verify()]))
      .map(({ status }) => status)
      .sort();
    expect(statuses).toEqual(["already-earned", "earned"]);
    expect(await current.awarded()).toEqual([
      { recognition: "first-verified" },
    ]);
    const anchor = await pool.query(
      'SELECT "lastBalanceReferenceId","proofDigest" FROM reserve_achievement_verification_anchors WHERE "userId"=$1',
      [current.owner],
    );
    expect(anchor.rows).toEqual([
      {
        lastBalanceReferenceId: receipt,
        proofDigest: expect.stringMatching(/^[a-f0-9]{64}$/),
      },
    ]);
    const claim = () =>
      current.asOwner(() => reserveAchievementRepository.claim(randomUUID()));
    await expect(claim()).resolves.toEqual({
      achievement: "first-month-reviewed",
      recognition: "first-verified",
    });
    await expect(claim()).resolves.toEqual({
      achievement: "reserve-lighthouse",
      recognition: "first-verified",
    });
    await expect(claim()).resolves.toMatchObject({ achievement: null });
    expect(await other.awarded()).toEqual([]);
  });

  it("honors a configured higher goal, then grants one real comparable crossing", async () => {
    const current = await seed();
    await current.setGoal("50.00", 3, "2026-11-30T12:00:00Z");
    await current.record(14999, "2026-12-01", "2026-12-01T12:00:00Z");
    for (const month of months) await current.prove(month);
    await expect(current.verify()).resolves.toEqual({
      status: "below-threshold",
    });
    await current.record(15000, "2026-12-03", "2026-12-03T12:00:00Z");
    await expect(current.verify()).resolves.toEqual({ status: "earned" });
    expect(await current.awarded()).toEqual([{ recognition: "crossing" }]);
  });

  it("does not award when a lower goal and a repeat balance precede the first verification", async () => {
    const current = await seed();
    await current.setGoal("100.00", 4, "2026-11-30T12:00:00Z");
    await current.record(16000, "2026-12-01", "2026-12-01T12:00:00Z");
    await current.setGoal("50.00", 3, "2026-12-02T12:00:00Z");
    await current.record(16000, "2026-12-03", "2026-12-03T12:00:00Z");
    for (const month of months) await current.prove(month);
    await expect(current.verify()).resolves.toEqual({
      status: "crossing-unproven",
    });
    await expect(current.verify()).resolves.toEqual({
      status: "crossing-unproven",
    });
    expect(await current.awarded()).toEqual([]);
  });
});

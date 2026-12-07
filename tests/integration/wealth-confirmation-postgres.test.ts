import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  confirmWealthReview,
  getWealthReview,
  reconcileExistingWealthReviewForAchievements,
  readRecordedWealthProgress,
} from "@/backend/repositories/portfolio-wealth-confirmation.repository";
import { manualPortfolioPositionService } from "@/backend/services/manual-portfolio-position.service";
import { reserveAchievementRepository } from "@/backend/repositories/reserve-achievement.repository";
import { runWithDataOwner } from "@/infrastructure/auth/data-owner-context";
import { todayInSaoPaulo } from "@/lib/valuation-date";
import { lastDayOfReviewMonth } from "@/lib/finance-month-review";

const configured = process.env.TEST_FINANCE_REVIEW_POSTGRES_URL;
const db = configured ? new URL(configured) : null;
if (
  db &&
  (db.hostname !== "127.0.0.1" || db.pathname !== "/investlab_review_test")
)
  throw new Error(
    "Use a disposable localhost database named investlab_review_test.",
  );
let pool: Pool;
function monthBefore(now: string, difference: number) {
  const day = new Date(now.slice(0, 7) + "-01T12:00:00Z");
  day.setUTCMonth(day.getUTCMonth() - difference);
  return day.toISOString().slice(0, 7);
}
const period = monthBefore(todayInSaoPaulo(), 1);
const previous = monthBefore(todayInSaoPaulo(), 2);
async function seed() {
  const owner = randomUUID();
  await pool.query("insert into auth_users(id,name,email) values($1,$1,$1)", [
    owner,
  ]);
  return {
    owner,
    asOwner: <T>(operation: () => T) => runWithDataOwner(owner, operation),
  };
}
async function importClose(
  owner: string,
  month: string,
  amount: string | null,
  method = "FECHAMENTO",
  date = lastDayOfReviewMonth(month),
) {
  const {
    rows: [source],
  } = await pool.query(
    `insert into imports ("userId", origin, "documentType", "fileName", "referenceDate", "status", "fileHash") values ($1,'B3','B3_POSITION_XLSX','ficticio.xlsx',$2,'CONFIRMED',replace($3,'-','')) returning id`,
    [owner, date, randomUUID()],
  );
  const {
    rows: [snapshot],
  } = await pool.query(
    'insert into position_snapshots ("userId","importId","referenceDate") values ($1,$2,$3) returning id',
    [owner, source.id, date],
  );
  const {
    rows: [position],
  } = await pool.query(
    `insert into position_items ("userId","snapshotId",product,"assetCode",quantity,"totalValue","valuationSource","curveTotalValue") values ($1,$2,'Ativo sintético','FICT3',1,$3,$4,$5) returning id`,
    [owner, snapshot.id, amount, method, method === "CURVA" ? amount : null],
  );
  return position.id;
}
async function revision(
  owner: Awaited<ReturnType<typeof seed>>,
  month = period,
) {
  const review = await owner.asOwner(() => getWealthReview(month));
  if (review.qualification.status === "blocked")
    throw new Error("Fixture should be available for confirmation");
  return review.qualification.revision;
}
describe.skipIf(!db)("wealth confirmation in isolated PostgreSQL", () => {
  beforeAll(() => {
    process.env.DATABASE_URL_POOLED = configured!;
    pool = new Pool({ connectionString: configured });
  });
  afterAll(async () => {
    await pool?.end();
    await (
      globalThis as typeof globalThis & { investLabDatabasePool?: Pool }
    ).investLabDatabasePool?.end();
  });
  it("awards from an ordinary confirmed B3 snapshot and fresh manual position with no scope marker", async () => {
    const a = await seed();
    const unrelated = await seed();
    const today = todayInSaoPaulo();
    await importClose(a.owner, monthBefore(today, 1), "60000", "CURVA");
    await a.asOwner(() =>
      manualPortfolioPositionService.create({
        product: "Posição manual fictícia",
        assetCode: "OTRA11",
        quantity: 1,
        currency: "BRL",
        totalValue: 20000,
        valueBasis: "total_value",
        positionDate: today,
      }),
    );
    expect(
      await unrelated.asOwner(() =>
        reconcileExistingWealthReviewForAchievements(a.owner),
      ),
    ).toEqual({ earned: false });
    expect(await a.asOwner(() => readRecordedWealthProgress(a.owner))).toBe(
      8_000_000n,
    );
    const reconcile = () =>
      a.asOwner(() => reconcileExistingWealthReviewForAchievements(a.owner));
    const results = await Promise.all([reconcile(), reconcile()]);
    expect(results.filter(({ earned }) => earned)).toHaveLength(1);
    expect(await reconcile()).toEqual({ earned: false });
    const { rowCount } = await pool.query(
      'select 1 from portfolio_wealth_confirmations where "userId" = $1',
      [a.owner],
    );
    expect(rowCount).toBe(0);
    const collection = await a.asOwner(() =>
      reserveAchievementRepository.collection(),
    );
    expect(collection.map(({ code }) => code).sort()).toEqual([
      "wealth-10000",
      "wealth-50000",
    ]);
    const claims = [];
    for (let index = 0; index < 2; index++) {
      claims.push(
        await a.asOwner(() => reserveAchievementRepository.claim(randomUUID())),
      );
    }
    expect(
      claims.every(
        (claim) =>
          "recognition" in claim && claim.recognition === "first-verified",
      ),
    ).toBe(true);
    expect(claims.map(({ achievement }) => achievement)).toEqual([
      "wealth-50000",
      "wealth-10000",
    ]);
    expect(claims[0]).toMatchObject({ morePending: true });
    expect(claims[1]).not.toHaveProperty("morePending");
    expect(
      await a.asOwner(() => reserveAchievementRepository.claim(randomUUID())),
    ).toEqual({ achievement: null });
  });

  it("keeps a direct high first verification idempotent and queues every new level", async () => {
    const a = await seed();
    const unrelated = await seed();
    await importClose(a.owner, period, "125000");
    const rev = await revision(a);
    expect(
      await unrelated.asOwner(() => confirmWealthReview(period, rev)),
    ).toBeNull();
    expect(
      await a.asOwner(() => confirmWealthReview(period, "a".repeat(64))),
    ).toBeNull();
    const results = await Promise.all([
      a.asOwner(() => confirmWealthReview(period, rev)),
      a.asOwner(() => confirmWealthReview(period, rev)),
    ]);
    expect(results.every((r) => r?.status === "confirmed")).toBe(true);
    expect(results.filter((r) => r?.earned)).toHaveLength(1);
    const collection = await a.asOwner(() =>
      reserveAchievementRepository.collection(),
    );
    expect(collection.map(({ code }) => code).sort()).toEqual([
      "wealth-10000",
      "wealth-100000",
      "wealth-50000",
    ]);
    const claims = [];
    for (let index = 0; index < 3; index++) {
      claims.push(
        await a.asOwner(() => reserveAchievementRepository.claim(randomUUID())),
      );
    }
    expect(
      claims.every(
        (claim) =>
          "recognition" in claim && claim.recognition === "first-verified",
      ),
    ).toBe(true);
    expect(claims.map(({ achievement }) => achievement)).toEqual([
      "wealth-100000",
      "wealth-50000",
      "wealth-10000",
    ]);
    expect(
      await a.asOwner(() => reserveAchievementRepository.claim(randomUUID())),
    ).toEqual({ achievement: null });
  });
  it("records a verified baseline, then awards a genuine comparable crossing", async () => {
    const a = await seed();
    await importClose(a.owner, previous, "8500");
    const old = await revision(a, previous);
    await expect(
      a.asOwner(() => confirmWealthReview(previous, old)),
    ).resolves.toMatchObject({ earned: false });
    await importClose(a.owner, period, "12000");
    const now = await revision(a);
    await expect(
      a.asOwner(() => confirmWealthReview(period, now)),
    ).resolves.toMatchObject({ earned: true });
    expect(
      await a.asOwner(() => reserveAchievementRepository.claim(randomUUID())),
    ).toEqual({ achievement: "wealth-10000", recognition: "crossing" });
  });
  it("blocks CURVA, missing valuation and an edited source revision", async () => {
    const a = await seed();
    await importClose(a.owner, period, "125000", "CURVA");
    expect(
      (await a.asOwner(() => getWealthReview(period))).qualification.status,
    ).toBe("blocked");
    const b = await seed();
    const id = await importClose(b.owner, period, "125000");
    const rev = await revision(b);
    await pool.query(
      'update position_items set "totalValue"=null where id=$1',
      [id],
    );
    expect(await b.asOwner(() => confirmWealthReview(period, rev))).toBeNull();
    expect(
      await b.asOwner(() => reserveAchievementRepository.collection()),
    ).toEqual([]);
  });
});

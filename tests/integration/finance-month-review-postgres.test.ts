/** Opt-in only. Point to a disposable localhost DB named investlab_review_test. */
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  declareFinancialSourceScope,
  loadFinancialSourceScope,
} from "@/backend/repositories/financial-source-scope.repository";
import { financialMonthReviewRepository as review } from "@/backend/repositories/financial-month-review.repository";
import { reserveAchievementRepository as badges } from "@/backend/repositories/reserve-achievement.repository";
import { parseStatementFile } from "@/backend/services/financial-statement-import-parser";
import { runWithDataOwner } from "@/infrastructure/auth/data-owner-context";

const configured = process.env.TEST_FINANCE_REVIEW_POSTGRES_URL;
const dbUrl = configured ? new URL(configured) : null;
if (
  dbUrl &&
  (dbUrl.hostname !== "127.0.0.1" ||
    dbUrl.pathname !== "/investlab_review_test")
)
  throw new Error(
    "Integration test requires the disposable localhost investlab_review_test database.",
  );
const month = "2026-11";
const account = "Inter fictício";
const realFile = (partial = false, suffix = "") => ({
  name: "conta-ficticia.csv",
  buffer: Buffer.from(
    `Extrato da conta\nPeríodo;0${partial ? 2 : 1}/11/2026 a 30/11/2026\nData;Descrição;Valor\n15/11/2026;Mercado ${suffix};-35,00`,
  ),
});
let pool: Pool;

async function seedOwner({
  file = realFile(),
  pending = false,
  linked = true,
} = {}) {
  const owner = randomUUID(),
    category = randomUUID(),
    entry = randomUUID(),
    statement = randomUUID();
  await pool.query("INSERT INTO auth_users(id,name,email) VALUES($1,$1,$1)", [
    owner,
  ]);
  await pool.query(
    'INSERT INTO financial_categories(id,"userId",kind,name) VALUES ($1,$2,$3,$4)',
    [category, owner, "EXPENSE", "Categoria fictícia"],
  );
  await pool.query(
    'INSERT INTO financial_entries(id,"userId","categoryId",kind,description,channel,"accountAlias","actualAmount","actualDate","reviewStatus") VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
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
      pending ? "REVERSAL_PENDING" : "NONE",
    ],
  );
  const parsed = parseStatementFile(file.name, file.buffer);
  // Intentionally claim a full period in metadata even if this file is partial.
  await pool.query(
    'INSERT INTO financial_statement_imports(id,"userId","fileHash",source,"accountAlias","declaredStart","declaredEnd") VALUES($1,$2,$3,$4,$5,$6,$7)',
    [
      statement,
      owner,
      parsed.hash,
      "ACCOUNT",
      account,
      "2026-11-01",
      "2026-11-30",
    ],
  );
  if (linked)
    await pool.query(
      'INSERT INTO financial_statement_import_rows("userId","importId","sourceRow","entryId") VALUES($1,$2,$3,$4)',
      [owner, statement, parsed.rows[0].sourceRow, entry],
    );
  return {
    owner,
    category,
    entry,
    statement,
    asOwner: <T>(operation: () => T) => runWithDataOwner(owner, operation),
  };
}
const confirm = (
  statement = realFile(),
  changes: Partial<Parameters<typeof review.confirm>[0]> = {},
) =>
  review.confirm({
    month,
    account,
    openingBalance: "100,00",
    closingBalance: "65,00",
    statement,
    ...changes,
  });

describe.skipIf(!dbUrl)("closed monthly review in isolated PostgreSQL", () => {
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
  it("blocks forged date metadata, unlinked rows, open month, other months and another owner's file", async () => {
    const partial = realFile(true);
    const a = await seedOwner({ file: partial });
    const b = await seedOwner({ linked: false });
    const isolated = await seedOwner({ file: realFile(false, "outra conta") });
    await expect(a.asOwner(() => review.status(month))).resolves.toMatchObject({
      status: "ready",
    });
    await expect(a.asOwner(() => confirm(partial))).resolves.toMatchObject({
      status: "blocked",
      reason: expect.stringContaining("período completo"),
    });
    await expect(b.asOwner(() => confirm())).resolves.toMatchObject({
      status: "blocked",
      reason: expect.stringContaining("ausentes"),
    });
    await expect(
      b.asOwner(() => confirm(realFile(), { month: "2099-09" })),
    ).resolves.toMatchObject({
      status: "blocked",
      reason: expect.stringContaining("mês que já terminou"),
    });
    await expect(
      b.asOwner(() => review.status("2026-10")),
    ).resolves.toMatchObject({ status: "blocked" });
    await expect(isolated.asOwner(() => confirm())).resolves.toMatchObject({
      status: "blocked",
      reason: expect.stringContaining("não foi importado"),
    });
    await expect(b.asOwner(() => badges.status())).resolves.toMatchObject({
      pending: false,
    });
  });
  it("retries a corrected review, commits one marker and one badge concurrently, and delivers it once", async () => {
    const a = await seedOwner({ pending: true });
    await expect(a.asOwner(() => confirm())).resolves.toMatchObject({
      status: "blocked",
      reason: expect.stringContaining("estornos"),
    });
    await pool.query(
      'UPDATE financial_entries SET "reviewStatus"=$1 WHERE id=$2',
      ["NONE", a.entry],
    );
    await expect(
      a.asOwner(() => confirm(realFile(), { closingBalance: "64,99" })),
    ).resolves.toMatchObject({
      status: "blocked",
      reason: expect.stringContaining("não bate"),
    });
    const results = await Promise.all([
      a.asOwner(() => confirm()),
      a.asOwner(() => confirm()),
      a.asOwner(() => confirm()),
    ]);
    expect(results.every((r) => r.status === "confirmed")).toBe(true);
    expect(
      (
        await pool.query(
          'SELECT * FROM financial_month_review_confirmations WHERE "userId"=$1',
          [a.owner],
        )
      ).rowCount,
    ).toBe(1);
    const collection = await a.asOwner(() => badges.collection());
    expect(collection.map((i) => i.code)).toEqual(["first-month-reviewed"]);
    const keys = [randomUUID(), randomUUID()];
    const claims = await Promise.all(
      keys.map((k) => a.asOwner(() => badges.claim(k))),
    );
    expect(
      claims.filter((c) => c.achievement === "first-month-reviewed"),
    ).toHaveLength(1);
    const winner =
      keys[claims.findIndex((c) => c.achievement === "first-month-reviewed")];
    await expect(a.asOwner(() => badges.claim(winner))).resolves.toMatchObject({
      achievement: "first-month-reviewed",
    });
    await expect(a.asOwner(() => badges.status())).resolves.toEqual({
      earned: false,
      pending: false,
      frameEnabled: false,
    });
  });
  it("confirms two accounts independently under races, original-file mismatch and case-normalized retries", async () => {
    const a = await seedOwner();
    const other = await seedOwner({ file: realFile(false, "tenant alheio") });
    const second = "Conta B fictícia";
    const secondFile = realFile(false, "segunda conta");
    const parsed = parseStatementFile(secondFile.name, secondFile.buffer);
    const entry = randomUUID(),
      statement = randomUUID();
    await pool.query(
      'INSERT INTO financial_entries(id,"userId","categoryId",kind,description,channel,"accountAlias","actualAmount","actualDate") VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [
        entry,
        a.owner,
        a.category,
        "EXPENSE",
        "Mercado fictício B",
        "ACCOUNT",
        second,
        "35.00",
        "2026-11-15",
      ],
    );
    await pool.query(
      'INSERT INTO financial_statement_imports(id,"userId","fileHash",source,"accountAlias","declaredStart","declaredEnd") VALUES($1,$2,$3,$4,$5,$6,$7)',
      [
        statement,
        a.owner,
        parsed.hash,
        "ACCOUNT",
        second,
        "2026-11-01",
        "2026-11-30",
      ],
    );
    await pool.query(
      'INSERT INTO financial_statement_import_rows("userId","importId","sourceRow","entryId") VALUES($1,$2,$3,$4)',
      [a.owner, statement, parsed.rows[0].sourceRow, entry],
    );
    await expect(
      a.asOwner(() => confirm(realFile(), { account: second })),
    ).resolves.toMatchObject({ status: "blocked" });
    await expect(
      other.asOwner(() => confirm(secondFile, { account: second })),
    ).resolves.toMatchObject({ status: "blocked" });
    const results = await Promise.all([
      a.asOwner(() => confirm()),
      a.asOwner(() => confirm(secondFile, { account: second })),
      a.asOwner(() => confirm(secondFile, { account: "  CONTA B FICTíCIA " })),
      a.asOwner(() => confirm(secondFile, { account: second })),
    ]);
    expect(results.map((r) => r.status)).toEqual([
      "confirmed",
      "confirmed",
      "confirmed",
      "confirmed",
    ]);
    await expect(
      a.asOwner(() => confirm(realFile(), { account: second })),
    ).resolves.toMatchObject({ status: "blocked" });
    await expect(
      a.asOwner(() => review.status(month, second)),
    ).resolves.toMatchObject({ status: "confirmed", account: second });
    await expect(
      a.asOwner(() => review.status(month, account)),
    ).resolves.toMatchObject({ status: "confirmed", account });
    expect(
      (
        await pool.query(
          'SELECT "accountAlias" FROM financial_month_review_confirmations WHERE "userId"=$1 ORDER BY "accountAlias"',
          [a.owner],
        )
      ).rows,
    ).toEqual([{ accountAlias: second }, { accountAlias: account }]);
    expect(
      (await a.asOwner(() => badges.collection())).map((badge) => badge.code),
    ).toEqual(["first-month-reviewed"]);
    const claim = await a.asOwner(() => badges.claim(randomUUID()));
    expect(claim.achievement).toBe("first-month-reviewed");
    expect(
      (await a.asOwner(() => badges.claim(randomUUID()))).achievement,
    ).toBeNull();
  });
  it("keeps the first badge unique across different fully checked months", async () => {
    const a = await seedOwner();
    await expect(a.asOwner(() => confirm())).resolves.toMatchObject({
      status: "confirmed",
    });
    const october = {
      name: "outubro.csv",
      buffer: Buffer.from(
        "Extrato da conta\nPeríodo;01/10/2026 a 31/10/2026\nData;Descrição;Valor\n15/10/2026;Mercado fictício;-35,00",
      ),
    };
    const parsed = parseStatementFile(october.name, october.buffer);
    const entry = randomUUID(),
      imported = randomUUID();
    await pool.query(
      'INSERT INTO financial_entries(id,"userId","categoryId",kind,description,channel,"accountAlias","actualAmount","actualDate") VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [
        entry,
        a.owner,
        a.category,
        "EXPENSE",
        "Mercado fictício",
        "ACCOUNT",
        account,
        "35.00",
        "2026-10-15",
      ],
    );
    await pool.query(
      'INSERT INTO financial_statement_imports(id,"userId","fileHash","source","accountAlias","declaredStart","declaredEnd") VALUES($1,$2,$3,$4,$5,$6,$7)',
      [
        imported,
        a.owner,
        parsed.hash,
        "ACCOUNT",
        account,
        "2026-10-01",
        "2026-10-31",
      ],
    );
    await pool.query(
      'INSERT INTO financial_statement_import_rows("userId","importId","sourceRow","entryId") VALUES($1,$2,$3,$4)',
      [a.owner, imported, parsed.rows[0].sourceRow, entry],
    );
    await expect(
      a.asOwner(() => confirm(october, { month: "2026-10" })),
    ).resolves.toMatchObject({ status: "confirmed" });
    expect(
      (
        await pool.query(
          'SELECT month FROM financial_month_review_confirmations WHERE "userId"=$1 ORDER BY month',
          [a.owner],
        )
      ).rows,
    ).toEqual([{ month: "2026-10" }, { month: "2026-11" }]);
    expect(
      (await a.asOwner(() => badges.collection())).map((i) => i.code),
    ).toEqual(["first-month-reviewed"]);
  });

  it("lists observed accounts for the target month without crossing tenants or declaring cards checked", async () => {
    const a = await seedOwner();
    const other = await seedOwner();
    await pool.query(
      'INSERT INTO financial_entries ("userId","categoryId",kind,description,channel,"accountAlias","actualAmount","actualDate") VALUES ($1,$2,$3,$4,$5,$6,$7,$8), ($1,$2,$3,$4,$9,$10,$7,$11), ($12,$13,$3,$4,$5,$14,$7,$8)',
      [
        a.owner,
        a.category,
        "EXPENSE",
        "Exemplo fictício",
        "ACCOUNT",
        "Conta sem registro no mês",
        "5.00",
        "2026-09-03",
        "CARD",
        account,
        "2026-11-15",
        other.owner,
        other.category,
        "Outra pessoa",
      ],
    );
    const read = (target: string) =>
      a.asOwner(() => loadFinancialSourceScope(target));
    const before = await read(month);
    expect(before.sources).toHaveLength(3);
    expect(before.sources).toEqual(
      expect.arrayContaining([
        { kind: "ACCOUNT", label: account, status: "statement-needs-review" },
        {
          kind: "ACCOUNT",
          label: "Conta sem registro no mês",
          status: "statement-missing",
        },
        { kind: "CARD", label: account, status: "card-proof-unavailable" },
      ]),
    );
    await a.asOwner(() => confirm());
    expect((await read(month)).sources).toContainEqual({
      kind: "ACCOUNT",
      label: account,
      status: "review-recorded",
    });
    expect((await read("2026-10")).sources).toContainEqual({
      kind: "ACCOUNT",
      label: account,
      status: "statement-missing",
    });
  });
  it("persists declaration per owner and month without awards, retaining new known sources", async () => {
    const a = await seedOwner();
    const b = await seedOwner();
    const read = () => a.asOwner(() => loadFinancialSourceScope(month));
    const before = await read();
    expect(before.declaration.state).toBe("absent");
    const save = () =>
      declareFinancialSourceScope(month, before.revision, "none-known");
    const [first, repeat] = await Promise.all([
      a.asOwner(save),
      a.asOwner(save),
    ]);
    expect(first?.declaration).toEqual({
      state: "saved",
      outsideSources: "none-known",
    });
    expect(repeat).toEqual(first);
    expect((await read()).declaration.state).toBe("saved");
    expect(
      (await b.asOwner(() => loadFinancialSourceScope(month))).declaration
        .state,
    ).toBe("absent");
    expect(
      (await a.asOwner(() => loadFinancialSourceScope("2026-10"))).declaration
        .state,
    ).toBe("absent");
    await pool.query(
      'INSERT INTO financial_statement_imports ("userId","fileHash",source,"accountAlias") VALUES ($1,$2,$3,$4)',
      [a.owner, "f".repeat(64), "CARD", "Fatura fictícia recém-observada"],
    );
    const next = await read();
    expect(next.declaration.state).toBe("stale");
    expect(next.sources).toContainEqual({
      kind: "CARD",
      label: "Fatura fictícia recém-observada",
      status: "card-proof-unavailable",
    });
    expect(await a.asOwner(save)).toBeNull();
    expect(
      (
        await a.asOwner(() =>
          declareFinancialSourceScope(month, next.revision, "reported"),
        )
      )?.declaration,
    ).toEqual({ state: "saved", outsideSources: "reported" });
    expect(await a.asOwner(() => badges.collection())).toEqual([]);
  });
  it("rolls back the monthly marker if saving the badge fails", async () => {
    const a = await seedOwner();
    await pool.query(
      `CREATE FUNCTION test_month_badge_failure() RETURNS trigger LANGUAGE plpgsql AS $$
         BEGIN
           IF NEW."userId" = '${a.owner}' THEN
             RAISE EXCEPTION 'synthetic badge write failure';
           END IF;
           RETURN NEW;
         END
       $$`,
    );
    await pool.query(
      "CREATE TRIGGER test_month_badge_failure BEFORE INSERT ON account_achievements FOR EACH ROW EXECUTE FUNCTION test_month_badge_failure()",
    );
    try {
      await expect(a.asOwner(() => confirm())).rejects.toThrow();
      await expect(
        a.asOwner(() => review.status(month)),
      ).resolves.toMatchObject({ status: "ready" });
      expect(await a.asOwner(() => badges.collection())).toEqual([]);
    } finally {
      await pool.query(
        "DROP TRIGGER test_month_badge_failure ON account_achievements",
      );
      await pool.query("DROP FUNCTION test_month_badge_failure()");
    }
    await expect(a.asOwner(() => confirm())).resolves.toMatchObject({
      status: "confirmed",
    });
  });
});

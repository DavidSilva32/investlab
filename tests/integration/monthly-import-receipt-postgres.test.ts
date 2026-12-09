import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, it, describe } from "vitest";
import { ImportRepository } from "@/backend/repositories/import.repository";
import {
  readMonthlyImportReceipt,
  readMonthlyImportReview,
} from "@/backend/repositories/monthly-import-review.repository";
import { runWithDataOwner } from "@/infrastructure/auth/data-owner-context";
const url = process.env.TEST_MONTH_RECEIPT_DB;
if (
  url &&
  (new URL(url).hostname !== "127.0.0.1" ||
    new URL(url).pathname !== "/invest_review_622_ficticio")
)
  throw Error("Use somente o banco de teste local.");
describe.skipIf(!url)("durable monthly receipt", () => {
  let pool: Pool;
  beforeAll(() => {
    process.env.DATABASE_URL_POOLED = url;
    pool = new Pool({ connectionString: url });
  });
  afterAll(async () => {
    await pool.end();
  });
  it("keeps the original receipt accessible after new review and a source rename", async () => {
    const owner = randomUUID(),
      other = randomUUID();
    await pool.query(
      "insert into auth_users(id,name,email) values($1,$1,$1),($2,$2,$2)",
      [owner, other],
    );
    const as = <T>(fn: () => T) => runWithDataOwner(owner, fn);
    const month = "2026-11";
    const read = () => as(() => readMonthlyImportReview(month, null));
    const initial = await read();
    expect(initial).toMatchObject({
      reviewedAt: null,
      changes: [],
    });
    await as(() => readMonthlyImportReview(month, initial!.snapshot));
    const repository = new ImportRepository();
    const input = {
      documentType: "B3_MOVEMENT_XLSX",
      fileName: "original.xlsx",
      fileHash: "a".repeat(64),
      movements: [
        {
          sourceRow: 2,
          direction: "CREDITO",
          occurredAt: "2026-11-03",
          movementType: "Transferência",
          product: "FICT3",
          assetCode: "FICT3",
          originalAssetCode: "FICT3",
          institution: "Fictícia",
          quantity: "1",
          unitPrice: "1",
          operationValue: "1",
          eventFingerprint: "a".repeat(32),
        },
      ],
    } as const;
    const first = await as(() =>
      repository.create({ ...input, movements: [...input.movements] }),
    );
    await as(() =>
      repository.create({
        ...input,
        fileName: "outro.xlsx",
        fileHash: "b".repeat(64),
        movements: [...input.movements],
      }),
    );
    const review = (await read())!;
    expect(review.changes).toHaveLength(1);
    const id = review.changes[0]!.id;
    const importChanged = (ownerId: string, date: string, key: string) =>
      runWithDataOwner(ownerId, () =>
        repository.create({
          ...input,
          fileHash: key.repeat(64),
          movements: [
            {
              ...input.movements[0],
              occurredAt: date,
              eventFingerprint: key.repeat(32),
            },
          ],
        }),
      );
    await importChanged(other, "2026-11-05", "c");
    await importChanged(owner, "2026-12-05", "d");
    expect((await read())!.snapshot).toBe(review.snapshot);
    await importChanged(owner, "2026-11-06", "e");
    expect(
      await as(() => readMonthlyImportReview(month, review.snapshot)),
    ).toBeNull();
    const refreshed = (await read())!;
    expect(refreshed.changes).toHaveLength(2);
    await as(() => readMonthlyImportReview(month, refreshed.snapshot));
    expect((await read())!.changes).toEqual([]);
    await pool.query('update imports set "fileName"=$1 where id=$2', [
      "alterado.xlsx",
      first.importId,
    ]);
    expect(await as(() => readMonthlyImportReceipt(month, id))).toMatchObject({
      result: "original.xlsx",
    });
    expect(
      await runWithDataOwner(other, () => readMonthlyImportReceipt(month, id)),
    ).toBeNull();
    expect(await as(() => readMonthlyImportReceipt("2026-12", id))).toBeNull();
  });
});

import { createHash } from "node:crypto";
import { and, asc, desc, eq, exists, inArray, ne, or, sql } from "drizzle-orm";
import { getDatabaseClient } from "@/infrastructure/database/client";
import { requireDataOwnerId } from "@/infrastructure/auth/data-owner-context";
import {
  b3ProventoItems,
  financialStatementImports,
  imports,
  monthlyImportChanges as changes,
  monthlyImportReviewMarkers as markers,
  movementItems,
  positionItems,
  positionSnapshots,
  tradingItems,
} from "@/infrastructure/database/schema";

type Tx = Parameters<
  Parameters<ReturnType<typeof getDatabaseClient>["transaction"]>[0]
>[0];
type Source = "bank" | "b3";
export async function lockMonthlyImportReview(tx: Tx, owner: string) {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${"monthly-import-review:" + owner},0))`,
  );
}
export const importChangeKey = (keys: readonly string[]) =>
  createHash("sha256")
    .update(JSON.stringify([...keys].sort()))
    .digest("hex");
export async function recordMonthlyImportChanges(
  tx: Tx,
  owner: string,
  source: Source,
  importId: string,
  keys: Readonly<Record<string, string>>,
  resultLabel: string | null,
) {
  const rows = Object.entries(keys).map(([month, changeKey]) => ({
    userId: owner,
    source,
    month,
    importId,
    changeKey,
    resultLabel,
  }));
  if (rows.length) await tx.insert(changes).values(rows).onConflictDoNothing();
}
function liveSource(tx: Tx, owner: string) {
  return or(
    and(
      eq(changes.source, "bank"),
      exists(
        tx
          .select({ id: financialStatementImports.id })
          .from(financialStatementImports)
          .where(
            and(
              eq(financialStatementImports.userId, owner),
              eq(financialStatementImports.id, changes.importId),
            ),
          ),
      ),
    ),
    and(
      eq(changes.source, "b3"),
      exists(
        tx
          .select({ id: imports.id })
          .from(imports)
          .where(
            and(
              eq(imports.userId, owner),
              eq(imports.id, changes.importId),
              eq(imports.status, "CONFIRMED"),
            ),
          ),
      ),
    ),
  );
}
const fields = {
  id: changes.id,
  source: changes.source,
  observedAt: changes.observedAt,
  result: changes.resultLabel,
};
export async function readMonthlyImportReceipt(month: string, id: number) {
  const owner = requireDataOwnerId();
  return getDatabaseClient().transaction(async (tx) => {
    const [receipt] = await tx
      .select(fields)
      .from(changes)
      .where(
        and(
          eq(changes.userId, owner),
          eq(changes.month, month),
          eq(changes.id, id),
          liveSource(tx, owner),
        ),
      )
      .limit(1);
    return receipt ?? null;
  });
}
export async function readMonthlyImportReview(
  month: string,
  expectedSnapshot: string | null,
) {
  const owner = requireDataOwnerId();
  return getDatabaseClient().transaction(async (tx) => {
    await lockMonthlyImportReview(tx, owner);
    const byMonth = and(eq(changes.userId, owner), eq(changes.month, month));
    const [marker] = await tx
      .select()
      .from(markers)
      .where(and(eq(markers.userId, owner), eq(markers.month, month)));
    const updated = await tx
      .select(fields)
      .from(changes)
      .where(
        and(
          byMonth,
          liveSource(tx, owner),
          sql`${changes.id} > case when ${changes.source}='bank' then ${marker?.bankCursor ?? 0}::bigint else ${marker?.b3Cursor ?? 0}::bigint end`,
        ),
      )
      .orderBy(asc(changes.id));
    const cursorFields = {
      bankCursor: marker?.bankCursor ?? 0,
      b3Cursor: marker?.b3Cursor ?? 0,
    };
    for (const change of updated) {
      const cursor = change.source === "bank" ? "bankCursor" : "b3Cursor";
      cursorFields[cursor] = change.id;
    }
    const signature = (reviewedAt: string | null, ids: number[]) =>
      createHash("sha256")
        .update(JSON.stringify([owner, month, reviewedAt, cursorFields, ids]))
        .digest("hex");
    const reviewedAt = marker?.reviewedAt.toISOString() ?? null;
    const snapshot = signature(
      reviewedAt,
      updated.map(({ id }) => id),
    );
    if (expectedSnapshot === null)
      return { reviewedAt, changes: marker ? updated : [], snapshot };
    if (expectedSnapshot !== snapshot) return null;
    const next = new Date();
    const nextFields = { ...cursorFields, reviewedAt: next };
    await tx
      .insert(markers)
      .values({ userId: owner, month, ...nextFields })
      .onConflictDoUpdate({
        target: [markers.userId, markers.month],
        set: nextFields,
      });
    return {
      reviewedAt: next.toISOString(),
      changes: [],
      snapshot: signature(next.toISOString(), []),
    };
  });
}

export function groupMonths(rows: ReadonlyArray<readonly [string, string]>) {
  const months = new Map<string, Set<string>>();
  for (const [date, key] of rows) {
    const month = date.slice(0, 7);
    const group = months.get(month) ?? new Set<string>();
    group.add(key);
    months.set(month, group);
  }
  return Object.fromEntries(
    [...months].map(([month, keys]) => [month, importChangeKey([...keys])]),
  );
}
const textFields = [
  "instrumentKind",
  "product",
  "institution",
  "account",
  "issuer",
  "issuerCnpj",
  "sourceType",
  "assetCode",
  "originalAssetCode",
  "isin",
  "indexer",
  "regimeType",
  "issuedAt",
  "maturityAt",
  "valuationSource",
] as const;
const numericFields = [
  "quantity",
  "availableQuantity",
  "unavailableQuantity",
  "unitPrice",
  "totalValue",
  "mtmUnitPrice",
  "mtmTotalValue",
  "curveUnitPrice",
  "curveTotalValue",
  "closingUnitPrice",
  "closingTotalValue",
] as const;
type Position = Record<
  (typeof textFields)[number] | (typeof numericFields)[number],
  string | null
>;
const normalize = (value: string | null) =>
  value?.normalize("NFC").trim().replace(/\s+/g, " ").toUpperCase() ?? null;
function numberKey(value: string | null) {
  return (
    value
      ?.replace(/(\.\d*?)0+$/, "$1")
      .replace(/\.$/, "")
      .replace(/^(-?)0+(?=\d)/, "$1")
      .replace(/^(-0)$/, "0") ?? null
  );
}
export function positionChangeKey(date: string, positions: Position[]) {
  return importChangeKey([
    date,
    ...positions.map((row) =>
      JSON.stringify([
        ...textFields.map((key) => normalize(row[key])),
        ...numericFields.map((key) => numberKey(row[key])),
      ]),
    ),
  ]);
}
const snapshotRows = (tx: Tx, owner: string, id: string) =>
  tx
    .select()
    .from(positionItems)
    .where(
      and(eq(positionItems.userId, owner), eq(positionItems.snapshotId, id)),
    );
export async function recordB3Position(
  tx: Tx,
  owner: string,
  importId: string,
  snapshotId: string,
  date: string,
  next: Position[] | null,
  filename: string,
) {
  if (next === null) {
    const persisted = await snapshotRows(tx, owner, snapshotId);
    const key = positionChangeKey(date, persisted);
    await recordMonthlyImportChanges(
      tx,
      owner,
      "b3",
      importId,
      { [date.slice(0, 7)]: key },
      filename,
    );
    return;
  }
  const key = positionChangeKey(date, next);

  const [previous] = await tx
    .select({ id: positionSnapshots.id })
    .from(positionSnapshots)
    .where(
      and(
        eq(positionSnapshots.userId, owner),
        eq(positionSnapshots.referenceDate, date),
        ne(positionSnapshots.id, snapshotId),
      ),
    )
    .orderBy(desc(positionSnapshots.createdAt), desc(positionSnapshots.id))
    .limit(1);
  if (
    previous &&
    key === positionChangeKey(date, await snapshotRows(tx, owner, previous.id))
  )
    return;
  await recordMonthlyImportChanges(
    tx,
    owner,
    "b3",
    importId,
    { [date.slice(0, 7)]: key },
    filename,
  );
}
export async function recordB3Rows(
  tx: Tx,
  owner: string,
  importId: string,
  kind: "movement" | "trade",
  rows: ReadonlyArray<readonly [string, string]>,
  filename: string,
) {
  if (!rows.length) return;
  const keys = [...new Set(rows.map(([, key]) => key))];
  const known =
    kind === "movement"
      ? await tx
          .select({ key: movementItems.eventFingerprint })
          .from(movementItems)
          .where(
            and(
              eq(movementItems.userId, owner),
              inArray(movementItems.eventFingerprint, keys),
            ),
          )
      : await tx
          .select({ key: tradingItems.identityFingerprint })
          .from(tradingItems)
          .where(
            and(
              eq(tradingItems.userId, owner),
              inArray(tradingItems.identityFingerprint, keys),
            ),
          );
  const seen = new Set(known.map((row) => row.key));
  await recordMonthlyImportChanges(
    tx,
    owner,
    "b3",
    importId,
    groupMonths(rows.filter(([, key]) => !seen.has(key))),
    filename,
  );
}
type Provento = Pick<
  typeof b3ProventoItems.$inferSelect,
  | "product"
  | "eventType"
  | "paymentDate"
  | "institution"
  | "quantity"
  | "unitPrice"
  | "netValue"
>;
export const proventoKey = (x: Provento) =>
  importChangeKey([
    JSON.stringify([
      x.paymentDate,
      normalize(x.product),
      normalize(x.eventType),
      normalize(x.institution),
      numberKey(x.quantity),
      numberKey(x.unitPrice),
      numberKey(x.netValue),
    ]),
  ]);
export async function recordB3Proventos(
  tx: Tx,
  owner: string,
  importId: string,
  rows: Provento[],
  filename: string,
) {
  if (!rows.length) return;
  const dates = [...new Set(rows.map((x) => x.paymentDate))];
  const prior = await tx
    .select()
    .from(b3ProventoItems)
    .where(
      and(
        eq(b3ProventoItems.userId, owner),
        eq(b3ProventoItems.status, "RECEIVED"),
        inArray(b3ProventoItems.paymentDate, dates),
      ),
    );
  const known = new Set(prior.map(proventoKey));
  await recordMonthlyImportChanges(
    tx,
    owner,
    "b3",
    importId,
    groupMonths(
      rows
        .map((x) => [x.paymentDate, proventoKey(x)] as const)
        .filter(([, key]) => !known.has(key)),
    ),
    filename,
  );
}

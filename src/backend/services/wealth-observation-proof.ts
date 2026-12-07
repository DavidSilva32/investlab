import { createHash } from "node:crypto";
import { decimalToCents } from "@/lib/portfolio-money";
import type { WealthObservation } from "@/lib/wealth-milestone-evidence";
import type {
  MonthlyPortfolioSnapshot,
  ManualPortfolioObservation,
  CurrentManualPortfolioPosition,
} from "./monthly-portfolio-review";
import {
  activeReconciliationLinks,
  getReconciliationCandidates,
  unresolvedReconciliationCandidates,
  type ReconciliationEvent,
} from "./position-reconciliation";

export type AttestableWealthObservation = {
  revision: string;
  // This remains unknown until the authenticated owner explicitly confirms
  // that no relevant sources are missing from the displayed set.
  observation: WealthObservation;
};
type Position = Omit<WealthObservation["positions"][number], "valueCents"> & {
  valueCents: bigint;
};
type Inputs = {
  owner: string;
  period: string;
  referenceDate: string;
  snapshot: MonthlyPortfolioSnapshot | null;
  b3Known: boolean;
  manual: ManualPortfolioObservation[];
  liveManual: CurrentManualPortfolioPosition[];
  links: ReconciliationEvent[];
  total: string | null;
  positionCount: number;
  untrackedManualCount: number;
};
const checksum = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");

export function buildAttestableWealthObservation(
  input: Inputs,
): AttestableWealthObservation | null {
  const { referenceDate } = input;
  const imported = input.snapshot?.positions ?? [];
  const currentManual = input.manual.filter(
    (position) => position.status === "ACTIVE",
  );
  const currentKeys = new Set(
    currentManual.map((position) => position.assetKey),
  );
  if (
    !input.owner ||
    !/^\d{4}-\d{2}-\d{2}$/.test(referenceDate) ||
    referenceDate.slice(0, 7) !== input.period ||
    (input.b3Known && !input.snapshot) ||
    (input.snapshot && input.snapshot.referenceDate !== referenceDate) ||
    input.untrackedManualCount !== 0 ||
    input.total === null ||
    input.liveManual.some((position) => !currentKeys.has(position.assetKey))
  )
    return null;

  const expectedLinks = new Set(
    input.links.map((link) => link.importedAssetKey),
  );
  const presentLinks = new Set(
    imported.map((position) => position.reconciliationAssetKey),
  );
  if ([...expectedLinks].some((key) => !presentLinks.has(key))) return null;
  const linked = new Map(
    input.links.map((link) => [link.importedAssetKey, link.manualAssetKey]),
  );
  const linkedManual = new Set(linked.values());
  const positions: Position[] = [];
  for (const position of imported) {
    const value = decimalToCents(position.totalValue);
    const manualKey =
      position.reconciliationAssetKey &&
      linked.get(position.reconciliationAssetKey);
    if (
      !position.identity ||
      value === null ||
      value < 0n ||
      (position.valuationSource !== "MTM" &&
        position.valuationSource !== "FECHAMENTO")
    )
      return null;
    positions.push({
      id: manualKey ? "manual:" + manualKey : "b3:" + position.identity,
      valueCents: value,
      valuation: "B3_IMPORTED",
      valuationDate: referenceDate,
    });
  }
  for (const position of currentManual) {
    if (linkedManual.has(position.assetKey)) continue;
    const foreign = position.currency !== "BRL";
    const value = decimalToCents(
      foreign ? position.convertedValueBrl : position.totalValue,
    );
    if (
      !position.assetKey ||
      position.positionDate !== referenceDate ||
      value === null ||
      value < 0n ||
      (foreign && position.conversionDate !== referenceDate)
    )
      return null;
    positions.push({
      id: "manual:" + position.assetKey,
      valueCents: value,
      valuation: foreign ? "MANUAL_CONVERTED" : "MANUAL_REPORTED",
      valuationDate: referenceDate,
      conversionDate: foreign ? position.conversionDate : null,
    });
  }
  const sorted = [...positions].sort((a, b) => a.id.localeCompare(b.id));
  const total = BigInt(input.total);
  if (
    !sorted.length ||
    sorted.length !== input.positionCount ||
    new Set(sorted.map((position) => position.id)).size !== sorted.length ||
    sorted.reduce((sum, position) => sum + position.valueCents, 0n) !== total
  )
    return null;
  const scopeVersion = checksum([
    Boolean(input.snapshot),
    sorted.map(({ id, valuation }) => [id, valuation]),
  ]);
  const revision = checksum([
    referenceDate,
    input.snapshot?.id ?? null,
    scopeVersion,
    sorted.map((position) => [
      position.id,
      position.valueCents.toString(),
      position.valuationDate,
      position.conversionDate,
    ]),
  ]);
  return {
    revision,
    observation: {
      owner: input.owner,
      observationId: revision,
      scopeVersion,
      coverage: "unknown",
      referenceDate,
      displayedValueCents: total,
      expectedPositions: sorted.length,
      positions: sorted,
    },
  };
}

function validOnOrBefore(value: string | null, today: string): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value > today)
    return false;
  const day = new Date(value + "T00:00:00Z");
  return (
    Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value
  );
}

/** Latest documented positions in InvestLab, assembled without rebasing or estimates. */
export function buildAssembledWealthObservation(input: {
  owner: string;
  today: string;
  snapshot: MonthlyPortfolioSnapshot | null;
  manual: CurrentManualPortfolioPosition[];
  events: ReconciliationEvent[];
}): AttestableWealthObservation | null {
  const { owner, today, snapshot, manual } = input;
  const date = snapshot?.referenceDate ?? null;
  if (snapshot && !validOnOrBefore(date, today)) return null;
  const imported = snapshot?.positions ?? [];
  const events = input.events.filter(
    ({ effectiveFrom }) => effectiveFrom <= today,
  );
  const links = activeReconciliationLinks(events);
  const importedKeys = imported.map(
    ({ reconciliationAssetKey }) => reconciliationAssetKey,
  );
  const liveKeys = new Set(manual.map(({ assetKey }) => assetKey));
  const byImported = new Map(
    links.map(({ manualAssetKey, importedAssetKey }) => [
      importedAssetKey,
      manualAssetKey,
    ]),
  );
  if (
    liveKeys.size !== manual.length ||
    byImported.size !== links.length ||
    links.some(
      ({ importedAssetKey }) =>
        importedKeys.filter((key) => key === importedAssetKey).length !== 1,
    )
  )
    return null;
  const coveredManual = new Set(byImported.values());
  const independent = manual.filter(
    ({ assetKey }) => !coveredManual.has(assetKey),
  );

  if (
    imported.length > 0 &&
    independent.length > 0 &&
    (imported.some(
      ({ product, reconciliationAssetKey }) =>
        !product?.trim() || !reconciliationAssetKey,
    ) ||
      independent.some(({ product }) => !product?.trim()) ||
      unresolvedReconciliationCandidates(
        getReconciliationCandidates(
          imported.map((row) => ({ ...row, product: row.product! })),
          independent.map((row) => ({ ...row, product: row.product! })),
        ),
        events,
      ).length > 0)
  )
    return null;

  const positions: Position[] = [];
  for (const row of imported) {
    const value = decimalToCents(row.totalValue);
    const alias =
      row.reconciliationAssetKey && byImported.get(row.reconciliationAssetKey);
    if (
      !row.identity ||
      value === null ||
      value < 0n ||
      (row.valuationSource !== "MTM" &&
        row.valuationSource !== "FECHAMENTO" &&
        row.valuationSource !== "INFORMADO" &&
        // The parser preserves the curve column from the confirmed B3 file.
        // Never substitute a later in-app CDI estimate for that recorded value.
        (row.valuationSource !== "CURVA" ||
          decimalToCents(row.curveTotalValue) !== value))
    )
      return null;
    positions.push({
      id: alias ? "manual:" + alias : "b3:" + row.identity,
      valueCents: value,
      valuation: "B3_IMPORTED",
      valuationDate: date,
    });
  }
  for (const row of independent) {
    const foreign = row.currency !== "BRL";
    const value = decimalToCents(
      foreign ? row.convertedValueBrl : row.totalValue,
    );
    if (
      !row.assetKey ||
      !row.currency ||
      !validOnOrBefore(row.positionDate ?? null, today) ||
      value === null ||
      value < 0n ||
      (foreign && row.conversionDate !== row.positionDate)
    )
      return null;
    positions.push({
      id: "manual:" + row.assetKey,
      valueCents: value,
      valuation: foreign ? "MANUAL_CONVERTED" : "MANUAL_REPORTED",
      valuationDate: row.positionDate!,
      conversionDate: foreign ? row.conversionDate : null,
    });
  }
  const sorted = positions.sort((a, b) => a.id.localeCompare(b.id));
  const referenceDate = sorted
    .map((row) => row.valuationDate!)
    .sort()
    .at(-1);
  if (
    !referenceDate ||
    new Set(sorted.map(({ id }) => id)).size !== sorted.length
  )
    return null;
  const scopeVersion = checksum([
    Boolean(snapshot),
    sorted.map(({ id, valuation }) => [id, valuation]),
  ]);
  const revision = checksum([
    referenceDate,
    snapshot?.id ?? null,
    scopeVersion,
    sorted.map(({ id, valueCents, valuationDate, conversionDate }) => [
      id,
      valueCents.toString(),
      valuationDate,
      conversionDate,
    ]),
  ]);
  return {
    revision,
    observation: {
      owner,
      observationId: revision,
      scopeVersion,
      coverage: "verified-recorded",
      referenceDate,
      displayedValueCents: sorted.reduce(
        (total, item) => total + item.valueCents,
        0n,
      ),
      expectedPositions: sorted.length,
      positions: sorted,
    },
  };
}

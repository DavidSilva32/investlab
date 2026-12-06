import type {
  CurrentManualPortfolioPosition,
  ManualPortfolioObservation,
  MonthlyPortfolioSnapshot,
} from "@/backend/services/monthly-portfolio-review";
import type { ReconciliationEvent } from "@/backend/services/position-reconciliation";
import { decimalToCents } from "@/lib/portfolio-money";

export type PortfolioSourcePosition = {
  label: string;
  referenceDate: string | null;
  conversionDate?: string | null;
  status:
    | "reported"
    | "no-value"
    | "method-unknown"
    | "date-missing"
    | "history-missing"
    | "linked"
    | "linked-b3-missing";
  method?: "MTM" | "CURVA" | "FECHAMENTO" | "INFORMADO";
};
export type PortfolioSourceEvidence = {
  b3: { referenceDate: string | null; positions: PortfolioSourcePosition[] };
  manual: PortfolioSourcePosition[];
};

const day = (value?: string | null) =>
  value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
const method = (value: string | null) =>
  value === "MTM" ||
  value === "CURVA" ||
  value === "FECHAMENTO" ||
  value === "INFORMADO"
    ? value
    : undefined;
const manualLabel = (position: {
  assetCode?: string | null;
  product?: string;
}) =>
  position.assetCode?.trim() ||
  position.product?.trim() ||
  "Posição manual sem identificação";

export function buildPortfolioSourceEvidence(
  snapshot: MonthlyPortfolioSnapshot | null,
  observations: ManualPortfolioObservation[],
  untracked: CurrentManualPortfolioPosition[],
  links: ReconciliationEvent[],
): PortfolioSourceEvidence {
  const date = day(snapshot?.referenceDate);
  const imported = snapshot?.positions ?? [];
  const linkByManual = new Map(
    links.map((link) => [link.manualAssetKey, link.importedAssetKey]),
  );
  const inSnapshot = new Set(
    imported.map(({ reconciliationAssetKey }) => reconciliationAssetKey),
  );
  const manual = observations.filter(({ status }) => status === "ACTIVE");
  const historical = new Set(manual.map(({ assetKey }) => assetKey));
  const untrackedKeys = new Set(untracked.map(({ assetKey }) => assetKey));

  return {
    b3: {
      referenceDate: date,
      positions: imported.map((input) => ({
        label: input.label?.trim() || "Posição B3 sem identificação",
        referenceDate: date,
        status:
          decimalToCents(input.totalValue) === null
            ? "no-value"
            : !method(input.valuationSource) || !input.identity
              ? "method-unknown"
              : "reported",
        method: method(input.valuationSource),
      })),
    },
    manual: [
      ...manual.map((position): PortfolioSourcePosition => {
        const referenceDate = day(position.positionDate);
        const foreign = position.currency !== "BRL";
        const conversionDate = foreign ? day(position.conversionDate) : null;
        const importedKey = linkByManual.get(position.assetKey);
        return {
          label: manualLabel(position),
          referenceDate,
          conversionDate,
          status: untrackedKeys.has(position.assetKey)
            ? "history-missing"
            : importedKey
              ? inSnapshot.has(importedKey)
                ? "linked"
                : "linked-b3-missing"
              : decimalToCents(
                    foreign ? position.convertedValueBrl : position.totalValue,
                  ) === null
                ? "no-value"
                : !referenceDate || (foreign && !conversionDate)
                  ? "date-missing"
                  : "reported",
        };
      }),
      ...untracked
        .filter(({ assetKey }) => !historical.has(assetKey))
        .map((position): PortfolioSourcePosition => ({
          label: manualLabel(position),
          referenceDate: day(position.positionDate),
          conversionDate: day(position.conversionDate),
          status: "history-missing",
        })),
    ],
  };
}

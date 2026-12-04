import {
  classifyInstrumentKind,
  type InstrumentKind,
} from "@/lib/instrument-kind";
import { getStrategyAssetClassId } from "@/lib/strategy-allocation";

export type AnalyzableEquityCandidate = {
  product: string;
  assetCode?: string | null;
  sourceType?: string | null;
  instrumentKind?: InstrumentKind | null;
  classification: {
    assetClass: string | null;
    subClass: string | null;
    geography: string | null;
  };
};

export function getAnalyzableEquityTicker(
  position: AnalyzableEquityCandidate,
): string | null {
  const ticker = position.assetCode?.trim().toUpperCase();
  if (!ticker || !/^[A-Z]{4}[0-9]{1,2}$/.test(ticker)) return null;

  const { instrumentKind, sourceType } = position;
  const nonEquityKind = (kind: InstrumentKind | null | undefined) =>
    kind && kind !== "EQUITY" && kind !== "UNKNOWN";
  if (
    nonEquityKind(instrumentKind) ||
    nonEquityKind(
      classifyInstrumentKind({ product: position.product, sourceType }),
    )
  ) {
    return null;
  }

  const classId = getStrategyAssetClassId({
    product: `${position.product} ${sourceType ?? ""}`,
    assetClass: position.classification.assetClass,
    subClass: position.classification.subClass,
    geography: position.classification.geography,
  });
  const identity =
    `${position.product} ${sourceType ?? ""} ${position.classification.subClass ?? ""}`
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("pt-BR");

  if (
    classId !== "brazilian_equities" ||
    /\bbdrs?\b/.test(identity) ||
    !/\b(acao|acoes|ordinaria|preferencial)\b/.test(identity)
  ) {
    return null;
  }

  return ticker;
}

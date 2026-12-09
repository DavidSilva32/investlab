import {
  buildAttestableWealthObservation,
  buildAssembledWealthObservation,
  type AttestableWealthObservation,
} from "./wealth-observation-proof";
import {
  buildPortfolioSourceEvidence,
  type PortfolioSourceEvidence,
} from "@/backend/services/portfolio-source-evidence";
import {
  activeReconciliationLinks,
  getReconciliationCandidates,
  unresolvedReconciliationCandidates,
  type ReconciliationEvent,
} from "@/backend/services/position-reconciliation";
import { inferPortfolioAssetClassification } from "@/backend/services/portfolio-classification";
import { decimalToCents } from "@/lib/portfolio-money";

export type MonthlyPortfolioSnapshot = {
  id: string;
  referenceDate: string | null;
  createdAt: Date | string;
  importedAt: Date | string;
  source: string;
  positions: Array<{
    identity: string | null;
    label?: string;
    product?: string;
    assetCode?: string | null;
    reconciliationAssetKey?: string;
    totalValue: string | null;
    valuationSource: string | null;
    curveTotalValue?: string | null;
  }>;
};

export type ManualPortfolioObservation = {
  assetKey: string;
  product: string;
  assetCode: string | null;
  currency: string;
  totalValue: string | null;
  convertedValueBrl: string | null;
  positionDate: string;
  conversionDate: string | null;
  status: "ACTIVE" | "DELETED";
  recordedAt: Date | string;
};

export type CurrentManualPortfolioPosition = {
  assetKey: string;
  product?: string;
  assetCode?: string | null;
  currency?: string;
  totalValue?: string | null;
  convertedValueBrl?: string | null;
  positionDate?: string;
  conversionDate?: string | null;
  updatedAt?: Date | string;
};

export type MonthlyPortfolioSnapshotSummary = {
  referenceDate: string;
  importedAt: string;
  sources: string[];
  sourceReferences: Array<{
    source: string;
    referenceDate: string;
    recordedAt?: string;
    importedAt?: string;
  }>;
  positionCount: number;
  valuedPositionCount: number;
  unvaluedPositionCount: number;
  knownValueCents: string | null;
  valuationMethods: string[];
  manualPositionDates: string[];
  manualConversionDates: string[];
  valuationReferenceDates: string[];
};

export type MonthlyPortfolioHistoryPoint = {
  period: string;
  summary: MonthlyPortfolioSnapshotSummary;
  completeness: "complete" | "partial";
};

export type MonthlyPortfolioReview = {
  availablePeriods: string[];
  history: MonthlyPortfolioHistoryPoint[];
  selectedPeriod: string | null;
  untrackedManualPositionCount: number;
  status:
    | "no_history"
    | "missing_snapshot"
    | "no_previous_close"
    | "insufficient_values"
    | "ready"
    | "partial";
  dateAlignment: "aligned" | "different_dates" | "outdated" | "unavailable";
  compositionCoverage: "equivalent" | "changed" | "unknown";
  valuationMethodCoverage: "equivalent" | "changed" | "unknown";
  current: MonthlyPortfolioSnapshotSummary | null;
  previous: MonthlyPortfolioSnapshotSummary | null;
  observedChangeCents: string | null;
  evidence?: PortfolioSourceEvidence;
  qualification?:
    { status: "ready" | "confirmed"; revision: string } | { status: "blocked" };
  gapMonths: number;
  flowSeparation: {
    status: "unavailable";
    explanation: string;
  };
};

export type ObservedAllocation = { label: string; valueCents: string }[];

type SummarizedClose = MonthlyPortfolioSnapshotSummary & {
  compositionKeys: string[];
  compositionKnown: boolean;
  valuationMethodKeys: string[];
  valuationMethodsKnown: boolean;
  conversionDatesComplete: boolean;
};

const flowExplanation =
  "Não é possível separar aportes de rendimento com os dados disponíveis. As movimentações importadas não comprovam cobertura completa nem distinguem com segurança aportes externos, transferências e compras ou vendas.";

function validReferenceDate(value: string | null) {
  if (value === null) return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function monthOf(referenceDate: string) {
  return referenceDate.slice(0, 7);
}

const portfolioTimeZone = "America/Sao_Paulo";
const portfolioDateFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: portfolioTimeZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function saoPauloParts(value: Date) {
  return Object.fromEntries(
    portfolioDateFormatter
      .formatToParts(value)
      .filter(({ type }) => type !== "literal")
      .map(({ type, value: part }) => [type, Number(part)]),
  ) as Record<"year" | "month" | "day" | "hour" | "minute" | "second", number>;
}

function monthOfTimestamp(value: number) {
  const { year, month } = saoPauloParts(new Date(value));
  return `${year}-${String(month).padStart(2, "0")}`;
}

function localDateTimeInSaoPaulo(year: number, month: number, day: number) {
  const targetAsUtc = Date.UTC(year, month - 1, day);
  let guess = targetAsUtc;
  // Resolve the timezone offset from the target local date rather than
  // assuming UTC-3, so historic daylight-saving changes remain correct.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = saoPauloParts(new Date(guess));
    const representedAsUtc = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    );
    guess = targetAsUtc - (representedAsUtc - guess);
  }
  return guess;
}

function monthIndex(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  return year * 12 + monthNumber - 1;
}

function timestamp(value: Date | string) {
  const parsed = value instanceof Date ? value.getTime() : Date.parse(value);
  return parsed;
}

function monthEndTimestamp(period: string) {
  const [year, month] = period.split("-").map(Number);
  return localDateTimeInSaoPaulo(year, month + 1, 1) - 1;
}

function latestFirst(
  left: MonthlyPortfolioSnapshot,
  right: MonthlyPortfolioSnapshot,
) {
  const dateOrder = right.referenceDate!.localeCompare(left.referenceDate!);
  if (dateOrder !== 0) return dateOrder;
  return (
    (Number.isFinite(timestamp(right.createdAt))
      ? timestamp(right.createdAt)
      : 0) -
      (Number.isFinite(timestamp(left.createdAt))
        ? timestamp(left.createdAt)
        : 0) || right.id.localeCompare(left.id)
  );
}

function latestManualState(
  observations: ManualPortfolioObservation[],
  cutoff: number,
) {
  const latestByAsset = new Map<string, ManualPortfolioObservation>();
  for (const observation of observations) {
    const recordedAt = timestamp(observation.recordedAt);
    if (recordedAt > cutoff) continue;
    const previous = latestByAsset.get(observation.assetKey);
    if (!previous || recordedAt > timestamp(previous.recordedAt)) {
      latestByAsset.set(observation.assetKey, observation);
    }
  }
  return [...latestByAsset.values()];
}

function summarize(
  snapshot: MonthlyPortfolioSnapshot | null,
  period: string,
  manualPositions: ManualPortfolioObservation[],
  reconciliationEvents: ReconciliationEvent[],
  captureAllocation?: (allocation: ObservedAllocation) => void,
): SummarizedClose {
  const links = activeReconciliationLinks(
    reconciliationEvents,
    snapshot?.referenceDate ?? `${period}-31`,
  );
  const linkedManual = new Set(links.map((event) => event.manualAssetKey));
  const aliasByImported = new Map(
    links.map((event) => [event.importedAssetKey, event.manualAssetKey]),
  );
  const contributingManual = manualPositions.filter(
    (position) => !linkedManual.has(position.assetKey),
  );
  const b3Positions = snapshot?.positions ?? [];
  const reconciledCoverageKnown = links.every((event) =>
    b3Positions.some(
      (position) => position.reconciliationAssetKey === event.importedAssetKey,
    ),
  );
  const b3Values = b3Positions.map((position) =>
    decimalToCents(position.totalValue),
  );
  const activeManual = contributingManual.filter(
    (position) => position.status === "ACTIVE",
  );
  const b3CompositionKeys = b3Positions.map((position) =>
    position.reconciliationAssetKey &&
    aliasByImported.has(position.reconciliationAssetKey)
      ? `manual:${aliasByImported.get(position.reconciliationAssetKey)}`
      : position.identity
        ? `b3:${position.identity}`
        : null,
  );
  const manualValuationMethods = activeManual.map((position) =>
    position.currency === "BRL"
      ? "MANUAL_REPORTED"
      : position.convertedValueBrl === null
        ? "MANUAL_UNCONVERTED"
        : "MANUAL_CONVERTED",
  );
  const manualValues = activeManual.map((position) =>
    decimalToCents(
      position.currency === "BRL"
        ? position.totalValue
        : position.convertedValueBrl,
    ),
  );
  if (captureAllocation) {
    const observedAllocation = new Map<string, bigint>();
    const group = (
      position: { product?: string; assetCode?: string | null },
      value: bigint | null,
    ) => {
      if (value === null) return;
      const label =
        inferPortfolioAssetClassification({
          product: position.product ?? "",
          assetCode: position.assetCode ?? null,
          issuer: null,
          institution: null,
          indexer: null,
          regimeType: null,
        }).assetClass ?? "Sem classificação";
      observedAllocation.set(
        label,
        (observedAllocation.get(label) ?? 0n) + value,
      );
    };
    b3Positions.forEach((position, i) => group(position, b3Values[i]));
    activeManual.forEach((position, i) => group(position, manualValues[i]));
    captureAllocation(
      Array.from(observedAllocation, ([label, value]) => ({
        label,
        valueCents: value.toString(),
      })).sort((a, b) => a.label.localeCompare(b.label, "pt-BR")),
    );
  }
  const values = [...b3Values, ...manualValues];
  const knownValues = values.filter((value) => value !== null);
  const knownValueCents = knownValues.reduce(
    (total, value) => total + value,
    0n,
  );
  const latestManualObservation = [...contributingManual].sort(
    (left, right) => timestamp(right.recordedAt) - timestamp(left.recordedAt),
  )[0];
  const sourceReferences = [
    ...(snapshot
      ? [
          {
            source: "B3",
            referenceDate: snapshot.referenceDate!,
            recordedAt: new Date(timestamp(snapshot.createdAt)).toISOString(),
            importedAt: new Date(timestamp(snapshot.importedAt)).toISOString(),
          },
        ]
      : []),
    ...(latestManualObservation
      ? [
          {
            source: "Valor informado",
            referenceDate: latestManualObservation.positionDate,
            recordedAt: new Date(
              timestamp(latestManualObservation.recordedAt),
            ).toISOString(),
          },
        ]
      : []),
  ];
  const latestReferenceDate =
    sourceReferences
      .map(({ referenceDate }) => referenceDate)
      .sort()
      .at(-1) ??
    manualPositions
      .map((position) => position.positionDate)
      .sort()
      .at(-1);
  const importedAt = [
    ...(snapshot ? [timestamp(snapshot.importedAt)] : []),
    ...contributingManual.map((position) => timestamp(position.recordedAt)),
  ]
    .filter(Number.isFinite)
    .reduce((latest, value) => Math.max(latest, value), 0);

  return {
    // A selected period always comes from at least one B3 or manual observation.
    referenceDate: latestReferenceDate!,
    importedAt: new Date(importedAt).toISOString(),
    sources: [...new Set(sourceReferences.map(({ source }) => source))],
    sourceReferences,
    positionCount: b3Positions.length + activeManual.length,
    valuedPositionCount: knownValues.length,
    unvaluedPositionCount: values.length - knownValues.length,
    knownValueCents:
      knownValues.length > 0
        ? knownValueCents.toString()
        : values.length === 0 &&
            reconciledCoverageKnown &&
            (snapshot || manualPositions.length > 0)
          ? "0"
          : null,
    valuationMethods: [
      ...new Set([
        ...b3Positions.flatMap((position) =>
          position.valuationSource ? [position.valuationSource] : [],
        ),
        ...manualValuationMethods,
      ]),
    ].sort(),
    manualPositionDates: [
      ...new Set(activeManual.map((position) => position.positionDate)),
    ].sort(),
    manualConversionDates: [
      ...new Set(
        activeManual.flatMap((position) =>
          position.currency !== "BRL" && position.convertedValueBrl !== null
            ? position.conversionDate
              ? [position.conversionDate]
              : []
            : [],
        ),
      ),
    ].sort(),
    valuationReferenceDates: [
      ...new Set([
        ...(snapshot?.referenceDate ? [snapshot.referenceDate] : []),
        ...activeManual.map((position) => position.positionDate),
        ...activeManual.flatMap((position) =>
          position.currency !== "BRL" && position.convertedValueBrl !== null
            ? position.conversionDate
              ? [position.conversionDate]
              : []
            : [],
        ),
      ]),
    ].sort(),
    compositionKeys: [
      ...b3CompositionKeys.flatMap((key) => (key ? [key] : [])),
      ...activeManual.map((position) => `manual:${position.assetKey}`),
    ].sort(),
    valuationMethodKeys: [
      ...b3Positions.flatMap((position, index) => {
        const key = b3CompositionKeys[index];
        return key ? [JSON.stringify([key, position.valuationSource])] : [];
      }),
      ...activeManual.map((position, index) =>
        JSON.stringify([
          `manual:${position.assetKey}`,
          manualValuationMethods[index],
        ]),
      ),
    ].sort(),
    valuationMethodsKnown: b3Positions.every(
      (position) => position.valuationSource !== null,
    ),
    conversionDatesComplete: activeManual.every(
      (position) =>
        position.currency === "BRL" ||
        position.convertedValueBrl === null ||
        Boolean(position.conversionDate),
    ),
    compositionKnown:
      reconciledCoverageKnown &&
      b3Positions.every((position) => position.identity !== null) &&
      activeManual.every((position) => Boolean(position.assetKey)),
  };
}

function compositionCoverage(
  current: SummarizedClose,
  previous: SummarizedClose,
): MonthlyPortfolioReview["compositionCoverage"] {
  if (!current.compositionKnown || !previous.compositionKnown) return "unknown";
  if (
    current.compositionKeys.length !== previous.compositionKeys.length ||
    current.compositionKeys.some(
      (key, index) => key !== previous.compositionKeys[index],
    )
  ) {
    return "changed";
  }
  return "equivalent";
}

function publicSummary({
  compositionKeys: _compositionKeys,
  compositionKnown: _compositionKnown,
  valuationMethodKeys: _valuationMethodKeys,
  valuationMethodsKnown: _valuationMethodsKnown,
  conversionDatesComplete: _conversionDatesComplete,
  ...summary
}: SummarizedClose): MonthlyPortfolioSnapshotSummary {
  return summary;
}

function monthlyHistory(
  periods: string[],
  snapshots: MonthlyPortfolioSnapshot[],
  manualObservations: ManualPortfolioObservation[],
  untrackedManualPositionCount: number,
  reconciliationEvents: ReconciliationEvent[],
): MonthlyPortfolioHistoryPoint[] {
  return [...periods].sort().map((period) => {
    const snapshot = snapshots
      .filter((candidate) => monthOf(candidate.referenceDate!) === period)
      .sort(latestFirst)[0];
    const manualPositions = latestManualState(
      manualObservations,
      monthEndTimestamp(period),
    );
    const close = summarize(
      snapshot ?? null,
      period,
      manualPositions,
      reconciliationEvents,
    );
    return {
      period,
      summary: publicSummary(close),
      completeness:
        untrackedManualPositionCount === 0 &&
        close.positionCount > 0 &&
        close.unvaluedPositionCount === 0 &&
        close.compositionKnown &&
        close.conversionDatesComplete
          ? "complete"
          : "partial",
    };
  });
}

function dateAlignment(
  current: MonthlyPortfolioSnapshotSummary,
  currentPeriod: string,
  previous: MonthlyPortfolioSnapshotSummary,
  previousPeriod: string,
): "aligned" | "different_dates" | "outdated" {
  const referenceGroups = [
    { dates: current.valuationReferenceDates, period: currentPeriod },
    { dates: previous.valuationReferenceDates, period: previousPeriod },
  ];
  if (
    referenceGroups.some(({ dates, period }) =>
      dates.some((date) => monthOf(date) < period),
    )
  ) {
    return "outdated";
  }
  if (
    referenceGroups.some(({ dates, period }) =>
      dates.some((date) => monthOf(date) > period),
    )
  ) {
    return "different_dates";
  }
  if (referenceGroups.some(({ dates }) => new Set(dates).size > 1)) {
    return "different_dates";
  }
  return "aligned";
}

function emptyResult(
  availablePeriods: string[],
  history: MonthlyPortfolioHistoryPoint[],
  selectedPeriod: string | null,
  untrackedManualPositionCount: number,
  status: "no_history" | "missing_snapshot",
): MonthlyPortfolioReview {
  return {
    availablePeriods,
    history,
    selectedPeriod,
    untrackedManualPositionCount,
    status,
    dateAlignment: "unavailable",
    compositionCoverage: "unknown",
    valuationMethodCoverage: "unknown",
    current: null,
    previous: null,
    observedChangeCents: null,
    gapMonths: 0,
    flowSeparation: { status: "unavailable", explanation: flowExplanation },
  };
}

export function calculateMonthlyPortfolioReview(
  snapshots: MonthlyPortfolioSnapshot[],
  selectedPeriod?: string | null,
  manualObservations: ManualPortfolioObservation[] = [],
  currentManualPositions: CurrentManualPortfolioPosition[] = [],
  reconciliationEvents: ReconciliationEvent[] = [],
  includeEvidence = false,
  proof?: {
    owner: string;
    recordedScope?: boolean;
    assembleAsOf?: string;
    capture: (proof: AttestableWealthObservation | null) => void;
  },
  captureAllocation?: (allocation: ObservedAllocation) => void,
): MonthlyPortfolioReview {
  const datedSnapshots = snapshots.filter((snapshot) =>
    validReferenceDate(snapshot.referenceDate),
  );
  if (proof?.assembleAsOf) {
    proof.capture(
      buildAssembledWealthObservation({
        owner: proof.owner,
        today: proof.assembleAsOf,
        snapshot:
          [...datedSnapshots].sort(latestFirst)[0] ?? snapshots[0] ?? null,
        manual: currentManualPositions,
        events: reconciliationEvents,
      }),
    );
  }
  const validManualObservations = manualObservations.filter((observation) =>
    Number.isFinite(timestamp(observation.recordedAt)),
  );
  const trackedManualKeys = new Set(
    validManualObservations.map((observation) => observation.assetKey),
  );
  const untrackedManualPositions = currentManualPositions.filter(
    (position) => !trackedManualKeys.has(position.assetKey),
  );
  const untrackedManualPositionCount = untrackedManualPositions.length;
  const legacyCurrentObservations = untrackedManualPositions.flatMap(
    (position): ManualPortfolioObservation[] => {
      if (
        !position.product ||
        !position.currency ||
        !position.positionDate ||
        !position.updatedAt ||
        !Number.isFinite(timestamp(position.updatedAt))
      ) {
        return [];
      }
      return [
        {
          assetKey: position.assetKey,
          product: position.product,
          assetCode: position.assetCode ?? null,
          currency: position.currency,
          totalValue: position.totalValue ?? null,
          convertedValueBrl: position.convertedValueBrl ?? null,
          positionDate: position.positionDate,
          conversionDate: position.conversionDate ?? null,
          status: "ACTIVE",
          recordedAt: position.updatedAt,
        },
      ];
    },
  );
  const allManualObservations = [
    ...validManualObservations,
    ...legacyCurrentObservations,
  ];
  const availablePeriods = [
    ...new Set([
      ...datedSnapshots.map((snapshot) => monthOf(snapshot.referenceDate!)),
      ...allManualObservations.map((observation) =>
        monthOfTimestamp(timestamp(observation.recordedAt)),
      ),
    ]),
  ].sort((left, right) => right.localeCompare(left));
  const history = monthlyHistory(
    availablePeriods,
    datedSnapshots,
    allManualObservations,
    untrackedManualPositionCount,
    reconciliationEvents,
  );
  const period = selectedPeriod ?? availablePeriods[0] ?? null;
  if (period === null)
    return emptyResult(
      availablePeriods,
      history,
      null,
      untrackedManualPositionCount,
      "no_history",
    );
  if (!availablePeriods.includes(period))
    return emptyResult(
      availablePeriods,
      history,
      period,
      untrackedManualPositionCount,
      "missing_snapshot",
    );

  const currentEnd = monthEndTimestamp(period);
  const currentSnapshot = datedSnapshots
    .filter((snapshot) => monthOf(snapshot.referenceDate!) === period)
    .sort(latestFirst)[0];
  const currentManual = latestManualState(allManualObservations, currentEnd);
  const currentClose = summarize(
    currentSnapshot ?? null,
    period,
    currentManual,
    reconciliationEvents,
    captureAllocation,
  );
  const current = publicSummary(currentClose);
  const evidence = includeEvidence
    ? {
        evidence: buildPortfolioSourceEvidence(
          currentSnapshot ?? null,
          currentManual,
          untrackedManualPositions,
          activeReconciliationLinks(
            reconciliationEvents,
            currentSnapshot?.referenceDate ?? `${period}-31`,
          ),
        ),
      }
    : {};
  if (proof && !proof.assembleAsOf) {
    const effectiveDate =
      currentSnapshot?.referenceDate ?? current.referenceDate;
    const imported = currentSnapshot?.positions ?? [];
    const manual = currentManual.filter(({ status }) => status === "ACTIVE");
    const links = activeReconciliationLinks(
      reconciliationEvents,
      currentSnapshot?.referenceDate ?? `${period}-31`,
    );
    const overlappingLinks =
      new Set(links.map(({ importedAssetKey }) => importedAssetKey)).size !==
      links.length;

    const unresolved =
      proof.recordedScope &&
      (overlappingLinks ||
        (imported.length > 0 &&
          manual.length > 0 &&
          (imported.some(
            ({ product, reconciliationAssetKey }) =>
              !product?.trim() || !reconciliationAssetKey,
          ) ||
            unresolvedReconciliationCandidates(
              getReconciliationCandidates(
                imported.map((position) => ({
                  product: position.product!,
                  assetCode: position.assetCode,
                  reconciliationAssetKey: position.reconciliationAssetKey,
                })),
                manual,
              ),
              reconciliationEvents.filter(
                ({ effectiveFrom }) => effectiveFrom <= effectiveDate,
              ),
            ).length > 0)));
    proof.capture(
      unresolved
        ? null
        : buildAttestableWealthObservation({
            owner: proof.owner,
            period,
            referenceDate: current.referenceDate,
            snapshot: currentSnapshot ?? null,
            b3Known: datedSnapshots.some(
              (row) => monthOf(row.referenceDate!) <= period,
            ),
            manual: currentManual,
            liveManual: currentManualPositions,
            links,
            total: current.knownValueCents,
            positionCount: current.positionCount,
            untrackedManualCount: untrackedManualPositionCount,
          }),
    );
  }
  const previousPeriod = availablePeriods.find(
    (available) => available < period,
  );

  if (!previousPeriod) {
    return {
      availablePeriods,
      history,
      ...evidence,
      selectedPeriod: period,
      untrackedManualPositionCount,
      status: "no_previous_close",
      dateAlignment: "unavailable",
      compositionCoverage: "unknown",
      valuationMethodCoverage: "unknown",
      current,
      previous: null,
      observedChangeCents: null,
      gapMonths: 0,
      flowSeparation: { status: "unavailable", explanation: flowExplanation },
    };
  }

  const previousEnd = monthEndTimestamp(previousPeriod);
  const previousSnapshot = datedSnapshots
    .filter((snapshot) => monthOf(snapshot.referenceDate!) === previousPeriod)
    .sort(latestFirst)[0];
  const previousManual = latestManualState(allManualObservations, previousEnd);
  const previousClose = summarize(
    previousSnapshot ?? null,
    previousPeriod,
    previousManual,
    reconciliationEvents,
  );
  const previous = publicSummary(previousClose);
  const gapMonths = Math.max(
    0,
    monthIndex(period) - monthIndex(previousPeriod) - 1,
  );
  const valuesAvailable =
    current.knownValueCents !== null && previous.knownValueCents !== null;

  if (!valuesAvailable) {
    return {
      availablePeriods,
      history,
      ...evidence,
      selectedPeriod: period,
      untrackedManualPositionCount,
      status: "insufficient_values",
      dateAlignment: "unavailable",
      compositionCoverage: "unknown",
      valuationMethodCoverage: "unknown",
      current,
      previous,
      observedChangeCents: null,
      gapMonths,
      flowSeparation: { status: "unavailable", explanation: flowExplanation },
    };
  }

  const complete =
    untrackedManualPositionCount === 0 &&
    current.positionCount > 0 &&
    current.unvaluedPositionCount === 0 &&
    previous.positionCount > 0 &&
    previous.unvaluedPositionCount === 0;
  const conversionDatesComplete =
    currentClose.conversionDatesComplete &&
    previousClose.conversionDatesComplete;
  const alignment = conversionDatesComplete
    ? dateAlignment(current, period, previous, previousPeriod)
    : "unavailable";
  const composition = compositionCoverage(currentClose, previousClose);
  const sourceSetsMatch =
    current.sources.length === previous.sources.length &&
    current.sources.every(
      (source, index) => source === previous.sources[index],
    );
  const valuationMethodKeysMatch =
    currentClose.valuationMethodKeys.length ===
      previousClose.valuationMethodKeys.length &&
    currentClose.valuationMethodKeys.every(
      (key, index) => key === previousClose.valuationMethodKeys[index],
    );
  const valuationMethodCoverage =
    currentClose.compositionKnown &&
    previousClose.compositionKnown &&
    currentClose.valuationMethodsKnown &&
    previousClose.valuationMethodsKnown
      ? valuationMethodKeysMatch
        ? "equivalent"
        : "changed"
      : "unknown";
  const observedChangeCents = (
    BigInt(current.knownValueCents!) - BigInt(previous.knownValueCents!)
  ).toString();

  return {
    availablePeriods,
    history,
    ...evidence,
    selectedPeriod: period,
    untrackedManualPositionCount,
    status:
      complete &&
      alignment === "aligned" &&
      composition === "equivalent" &&
      sourceSetsMatch &&
      valuationMethodCoverage === "equivalent" &&
      gapMonths === 0
        ? "ready"
        : "partial",
    dateAlignment: alignment,
    compositionCoverage: sourceSetsMatch ? composition : "changed",
    valuationMethodCoverage,
    current,
    previous,
    observedChangeCents,
    gapMonths,
    flowSeparation: { status: "unavailable", explanation: flowExplanation },
  };
}

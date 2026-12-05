import { Unzip, UnzipInflate } from "fflate";
import { ApplicationError } from "@/backend/errors/application-error";
import { checkCvmResponse } from "./cvm-http";
import { logger } from "@/infrastructure/logging/logger";
import { getCurrentRequestId } from "@/infrastructure/logging/request-context";
import type {
  FundamentalPeriod,
  FundamentalsProvider,
} from "./fundamentals.provider";

const cvmBaseUrl = "https://dados.cvm.gov.br/dados/CIA_ABERTA";
// Bound each download/stream independently, including stalled response bodies.
const cvmDownloadBudgetMs = 65_000;
const requiredAccounts = new Set([
  "3.01",
  "3.09",
  "3.11",
  "3.13",
  "3.11.01",
  "3.11.02",
  "2.03",
  "2.03.09",
  "2.07",
  "2.08",
  "1",
  "2",
  "1.01.01",
  "2.01.04",
  "2.02.01",
]);

type CvmRow = Record<string, string>;
type Issuer = { code: string; name: string; status: string | null };
type AccountValue = {
  version: number | null;
  value: string | null;
  label: string | null;
} & (
  | { ambiguous?: false; ambiguousLabels?: never }
  | { ambiguous: true; ambiguousLabels: string[] }
);
type SelectedAccount = AccountValue & { code: string };
type PeriodAccounts = {
  accounts: Map<string, AccountValue>;
  periodStart: string | null;
  periodEnd: string;
  filingReferenceDate: string;
  exerciseOrder: "last" | "previous";
};
type AccountMap = Map<string, AccountValue>;

function normalizedDate(value: string | undefined) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value?.trim() ?? "") ? value!.trim() : null;
}

function normalizedExerciseOrder(value: string | undefined) {
  const order = (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
  if (order.includes("ULTIMO") && !order.includes("PENULTIMO")) return "last";
  if (order.includes("PENULTIMO")) return "previous";
  return null;
}

function splitCsvLine(line: string) {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"') {
      if (quoted && line[index + 1] === '"') {
        cell += character;
        index += 1;
      } else quoted = !quoted;
    } else if (character === ";" && !quoted) {
      cells.push(cell);
      cell = "";
    } else cell += character;
  }
  cells.push(cell);
  return cells;
}

function rowFromLine(header: string[], line: string): CvmRow {
  return Object.fromEntries(
    splitCsvLine(line).map((cell, index) => [header[index] ?? "", cell]),
  );
}

function normalizeCnpj(value: string) {
  return value.replace(/\D/g, "");
}

function normalizeCvmCode(value: string | undefined) {
  const numeric = Number(value?.trim());
  return Number.isFinite(numeric) ? String(numeric) : (value?.trim() ?? "");
}

function normalizedValue(value: string | undefined, scale: string | undefined) {
  if (!value) return null;
  const normalized = value.includes(",")
    ? value.replace(/\./g, "").replace(",", ".")
    : value;
  const amount = Number(normalized);
  if (!Number.isFinite(amount)) return null;
  const normalizedScale = scale?.trim().toUpperCase();
  const multiplier =
    normalizedScale === "MIL"
      ? 1_000
      : normalizedScale === "UNIDADE" || normalizedScale === "REAIS"
        ? 1
        : null;
  if (multiplier === null) return null;
  return (amount * multiplier).toFixed(2);
}

function normalizedPeriodBasis(
  document: "DFP" | "ITR",
  periodStart: string | null,
  periodEnd: string,
) {
  const year = periodEnd.slice(0, 4);
  if (
    document === "DFP" &&
    periodStart === `${year}-01-01` &&
    periodEnd === `${year}-12-31`
  )
    return "annual" as const;
  if (document !== "ITR" || !periodStart) return "unknown" as const;
  if (
    periodStart === `${year}-01-01` &&
    [`${year}-03-31`, `${year}-06-30`, `${year}-09-30`].includes(periodEnd)
  )
    return "year_to_date" as const;
  const quarterMonth = ["03-31", "06-30", "09-30", "12-31"].find(
    (end) => `${year}-${end}` === periodEnd,
  );
  if (!quarterMonth) return "unknown" as const;
  const quarterStart =
    quarterMonth === "03-31"
      ? `${year}-01-01`
      : quarterMonth === "06-30"
        ? `${year}-04-01`
        : quarterMonth === "09-30"
          ? `${year}-07-01`
          : `${year}-10-01`;
  return periodStart === quarterStart
    ? ("quarterly" as const)
    : ("unknown" as const);
}

function needsPriorYearLtmRoeBalances(
  annualPeriods: FundamentalPeriod[],
  itrPeriods: FundamentalPeriod[],
) {
  const usableEquity = (period: FundamentalPeriod) =>
    period.equity !== null &&
    Number.isFinite(Number(period.equity)) &&
    Boolean(period.equityVersion) &&
    Boolean(period.equityAccount) &&
    period.equityConcept === "consolidated_equity";
  const hasSupportedNetIncome = (period: FundamentalPeriod) =>
    period.netIncome !== null &&
    Number.isFinite(Number(period.netIncome)) &&
    Boolean(period.netIncomeVersion) &&
    Boolean(period.netIncomeAccount) &&
    period.netIncomeConcept === "consolidated_net_income";
  const currentFlows = itrPeriods.filter(
    (period) =>
      period.sourceDocument === "ITR" &&
      period.periodBasis === "year_to_date" &&
      period.exerciseOrder === "last" &&
      Boolean(period.periodStart) &&
      Boolean(period.periodEnd) &&
      Boolean(period.filingReferenceDate) &&
      period.periodStart === `${period.periodEnd?.slice(0, 4)}-01-01` &&
      hasSupportedNetIncome(period),
  );
  const supportedFlows = currentFlows.filter((current) => {
    const priorDate = `${Number(current.periodEnd!.slice(0, 4)) - 1}${current.periodEnd!.slice(4)}`;
    const annual = annualPeriods.filter(
      (period) =>
        period.sourceDocument === "DFP" &&
        period.periodType === "annual" &&
        period.periodBasis === "annual" &&
        period.exerciseOrder === "last" &&
        period.periodStart === `${priorDate.slice(0, 4)}-01-01` &&
        period.periodEnd === `${priorDate.slice(0, 4)}-12-31` &&
        hasSupportedNetIncome(period) &&
        period.netIncomeConcept === current.netIncomeConcept,
    );
    const comparative = itrPeriods.filter(
      (comparative) =>
        comparative.sourceDocument === "ITR" &&
        comparative.periodBasis === "year_to_date" &&
        comparative.exerciseOrder === "previous" &&
        comparative.filingReferenceDate === current.filingReferenceDate &&
        comparative.periodStart === `${priorDate.slice(0, 4)}-01-01` &&
        (comparative.periodEnd ?? comparative.referenceDate) === priorDate &&
        hasSupportedNetIncome(comparative) &&
        comparative.netIncomeVersion === current.netIncomeVersion &&
        comparative.netIncomeAccount === current.netIncomeAccount &&
        comparative.netIncomeConcept === current.netIncomeConcept,
    );
    return annual.length === 1 && comparative.length === 1;
  });
  if (supportedFlows.length === 0) return false;
  const latestSupportedFlow = supportedFlows.sort((left, right) =>
    right.periodEnd!.localeCompare(left.periodEnd!),
  )[0]!;
  const endingBalance = itrPeriods.find(
    (balance) =>
      balance.sourceDocument === "ITR" &&
      balance.exerciseOrder === "last" &&
      balance.filingReferenceDate === latestSupportedFlow.filingReferenceDate &&
      (balance.periodEnd ?? balance.referenceDate) ===
        latestSupportedFlow.periodEnd &&
      usableEquity(balance),
  );
  if (!endingBalance) return false;
  const priorDate = `${Number(latestSupportedFlow.periodEnd!.slice(0, 4)) - 1}${latestSupportedFlow.periodEnd!.slice(4)}`;
  return !itrPeriods.some(
    (opening) =>
      opening.sourceDocument === "ITR" &&
      opening.exerciseOrder === "previous" &&
      opening.filingReferenceDate === latestSupportedFlow.filingReferenceDate &&
      (opening.periodEnd ?? opening.referenceDate) === priorDate &&
      usableEquity(opening) &&
      opening.equityAccount === endingBalance.equityAccount &&
      opening.equityConcept === endingBalance.equityConcept &&
      opening.equityVersion === endingBalance.equityVersion,
  );
}

function hasYearEndEquity(periods: FundamentalPeriod[], year: number) {
  return periods.some(
    (period) =>
      period.sourceDocument === "DFP" &&
      period.periodType === "annual" &&
      period.periodBasis === "annual" &&
      period.exerciseOrder === "last" &&
      period.referenceDate === `${year}-12-31` &&
      period.periodStart === `${year}-01-01` &&
      period.periodEnd === `${year}-12-31` &&
      period.equity !== null &&
      Number.isFinite(Number(period.equity)) &&
      Boolean(period.equityVersion) &&
      ["2.03", "2.07", "2.08"].includes(period.equityAccount ?? "") &&
      period.equityConcept === "consolidated_equity",
  );
}

function accountValue(period: AccountMap, account: string) {
  return period.get(account)?.value ?? null;
}

function accountLabel(period: AccountMap, account: string) {
  return period.get(account)?.label ?? null;
}

function accountVersion(period: AccountMap, account: string) {
  const version = period.get(account)?.version;
  return version === null || version === undefined ? null : String(version);
}

function normalizedAccountLabel(value: string | undefined) {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

function isExplicitlyIndividualEquityLabel(value: string) {
  return /^PATRIMONIO LIQUIDO INDIVIDUAL(?:\s|$)/.test(
    normalizedAccountLabel(value),
  );
}

function selectedAccount(
  accounts: AccountMap,
  acceptedCodes: string[],
  acceptedLabels: string[],
  ambiguityByAcceptedLabel = false,
): SelectedAccount | null {
  const acceptedAccounts = [...accounts.entries()].filter(([code]) =>
    acceptedCodes.includes(code),
  );
  if (
    acceptedAccounts.some(
      ([, account]) =>
        account.ambiguous &&
        (!ambiguityByAcceptedLabel ||
          account.ambiguousLabels.some(
            (label) => !isExplicitlyIndividualEquityLabel(label),
          )),
    )
  )
    return null;
  const candidates = acceptedAccounts
    .filter(
      ([, account]) =>
        !account.ambiguous &&
        acceptedLabels.includes(
          normalizedAccountLabel(account.label ?? undefined),
        ),
    )
    .map(([code, account]) => ({ ...account, code }));
  return candidates.length === 1 ? candidates[0]! : null;
}

const consolidatedNetIncomeLabels = [
  "LUCRO/PREJUIZO CONSOLIDADO DO PERIODO",
  "LUCRO OU PREJUIZO CONSOLIDADO DO PERIODO",
  "LUCRO OU PREJUIZO LIQUIDO CONSOLIDADO DO PERIODO",
];
const consolidatedEquityLabels = ["PATRIMONIO LIQUIDO CONSOLIDADO"];
const parentNetIncomeLabels = [
  "ATRIBUIDO A SOCIOS DA EMPRESA CONTROLADORA",
  "LUCRO/PREJUIZO ATRIBUIDO AOS SOCIOS DA EMPRESA CONTROLADORA",
  "LUCRO/PREJUIZO ATRIBUIDO AOS ACIONISTAS DA EMPRESA CONTROLADORA",
  "LUCRO OU PREJUIZO ATRIBUIDO AOS SOCIOS DA EMPRESA CONTROLADORA",
  "LUCRO OU PREJUIZO ATRIBUIDO AOS ACIONISTAS DA EMPRESA CONTROLADORA",
];
const nonControllingNetIncomeLabels = [
  "ATRIBUIDO A SOCIOS NAO CONTROLADORES",
  "LUCRO/PREJUIZO ATRIBUIDO AOS SOCIOS NAO CONTROLADORES",
  "LUCRO/PREJUIZO ATRIBUIDO AOS ACIONISTAS NAO CONTROLADORES",
  "LUCRO OU PREJUIZO ATRIBUIDO AOS SOCIOS NAO CONTROLADORES",
  "LUCRO OU PREJUIZO ATRIBUIDO AOS ACIONISTAS NAO CONTROLADORES",
];
const nonControllingEquityLabels = [
  "PARTICIPACAO DOS ACIONISTAS NAO CONTROLADORES",
  "PARTICIPACAO DOS SOCIOS NAO CONTROLADORES",
];

function sumAccountValues(period: AccountMap, accounts: string[]) {
  const values = accounts.map((account) => accountValue(period, account));
  if (values.some((value) => value === null)) return null;
  return (values as string[])
    .reduce((total, value) => total + Number(value), 0)
    .toFixed(2);
}

async function streamResponse(
  response: Response,
  onLine: (line: string) => void,
) {
  if (!response.body) throw new Error("CVM response has no body");
  const reader = response.body.getReader();
  const decoder = new TextDecoder("iso-8859-1");
  let pending = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    pending += decoder.decode(value, { stream: true });
    const lines = pending.split(/\r?\n/);
    pending = lines.pop()!;
    lines.forEach(onLine);
  }
  pending += decoder.decode();
  if (pending) onLine(pending);
}

export class CvmFundamentalsProvider implements FundamentalsProvider {
  constructor(private readonly fetcher: typeof fetch = fetch) {}

  private async resolveIssuer(cnpj: string, ticker: string) {
    const startedAt = Date.now();
    const requestId = getCurrentRequestId();
    logger.info("stock_fundamentals_cvm_issuer_started", {
      requestId,
      ticker,
      cnpjAvailable: cnpj.length === 14,
    });
    try {
      return await this.resolveIssuerFromCvm(
        cnpj,
        ticker,
        startedAt,
        requestId,
      );
    } catch (error) {
      logger.warn("stock_fundamentals_cvm_issuer_failed", {
        requestId,
        ticker,
        durationMs: Date.now() - startedAt,
        errorType: error instanceof Error ? error.name : "UnknownError",
      });
      throw error;
    }
  }

  private async resolveIssuerFromCvm(
    cnpj: string,
    ticker: string,
    startedAt: number,
    requestId: string | undefined,
  ) {
    const response = await this.fetcher(
      `${cvmBaseUrl}/CAD/DADOS/cad_cia_aberta.csv`,
      { signal: AbortSignal.timeout(cvmDownloadBudgetMs) },
    );
    logger.info("stock_fundamentals_cvm_issuer_response_received", {
      requestId,
      ticker,
      httpStatus: response.status,
      timeToHeadersMs: Date.now() - startedAt,
    });
    checkCvmResponse(response, "CAD");
    let header: string[] | null = null;
    let issuer: Issuer | null = null;
    await streamResponse(response, (line) => {
      if (!header) {
        header = splitCsvLine(line);
        return;
      }
      const row = rowFromLine(header, line);
      if (normalizeCnpj(row.CNPJ_CIA ?? "") !== cnpj) return;
      issuer = {
        code: row.CD_CVM ?? "",
        name: row.DENOM_SOCIAL ?? "",
        status: row.SIT ?? null,
      };
    });
    const resolvedIssuer = issuer as Issuer | null;
    if (!resolvedIssuer?.code)
      throw new ApplicationError(
        "A companhia identificada para o ativo não foi encontrada no cadastro da CVM.",
        404,
      );
    logger.info("stock_fundamentals_cvm_issuer_resolved", {
      requestId,
      ticker,
      cnpj,
      cvmCode: resolvedIssuer.code,
      status: resolvedIssuer.status,
      durationMs: Date.now() - startedAt,
    });
    return resolvedIssuer;
  }

  private async readDocument(
    document: "DFP" | "ITR",
    year: number,
    cnpj: string,
    cvmCode: string,
    ticker: string,
  ): Promise<FundamentalPeriod[]> {
    const startedAt = Date.now();
    const requestId = getCurrentRequestId();
    try {
      return await this.readCvmDocument(
        document,
        year,
        cnpj,
        cvmCode,
        ticker,
        startedAt,
        requestId,
      );
    } catch (error) {
      logger.warn("stock_fundamentals_cvm_document_failed", {
        requestId,
        ticker,
        document,
        year,
        durationMs: Date.now() - startedAt,
        errorType: error instanceof Error ? error.name : "UnknownError",
      });
      throw error;
    }
  }

  private async readCvmDocument(
    document: "DFP" | "ITR",
    year: number,
    cnpj: string,
    cvmCode: string,
    ticker: string,
    startedAt: number,
    requestId: string | undefined,
  ): Promise<FundamentalPeriod[]> {
    const url = `${cvmBaseUrl}/DOC/${document}/DADOS/${document.toLowerCase()}_cia_aberta_${year}.zip`;
    logger.info("stock_fundamentals_cvm_document_started", {
      requestId,
      ticker,
      document,
      year,
    });
    const response = await this.fetcher(url, {
      signal: AbortSignal.timeout(cvmDownloadBudgetMs),
    });
    const timeToHeadersMs = Date.now() - startedAt;
    logger.info("stock_fundamentals_cvm_document_response_received", {
      requestId,
      ticker,
      document,
      year,
      httpStatus: response.status,
      timeToHeadersMs,
    });
    checkCvmResponse(response, document);
    if (!response.body) throw new Error(`CVM ${document} response has no body`);

    const periods = new Map<string, PeriodAccounts>();
    let matchedRows = 0;
    let cnpjMatches = 0;
    let cvmCodeMatches = 0;
    let latestPeriodMatches = 0;
    let requiredAccountMatches = 0;
    let completedFiles = 0;
    let bytesRead = 0;
    let streamWaitMs = 0;
    let unzipProcessingMs = 0;
    const unzip = new Unzip();
    unzip.register(UnzipInflate);
    await new Promise<void>(async (resolve, reject) => {
      let readerDone = false;
      let activeFiles = 0;
      let settled = false;
      const settle = () => {
        if (!settled && readerDone && activeFiles === 0) {
          settled = true;
          resolve();
        }
      };
      unzip.onfile = (file) => {
        const relevant =
          file.name.includes("_con_") && file.name.endsWith(".csv");
        if (!relevant) {
          file.ondata = () => undefined;
          file.start();
          return;
        }
        activeFiles += 1;
        let header: string[] | null = null;
        let pending = "";
        const decoder = new TextDecoder("iso-8859-1");
        const consume = (line: string) => {
          if (!header) {
            header = splitCsvLine(line);
            return;
          }
          const row = rowFromLine(header, line);
          if (normalizeCnpj(row.CNPJ_CIA ?? "") !== cnpj) return;
          cnpjMatches += 1;
          if (normalizeCvmCode(row.CD_CVM) !== normalizeCvmCode(cvmCode))
            return;
          cvmCodeMatches += 1;
          const exerciseOrder = normalizedExerciseOrder(row.ORDEM_EXERC);
          if (
            !exerciseOrder ||
            (document === "DFP" && exerciseOrder !== "last")
          )
            return;
          latestPeriodMatches += 1;
          if (!requiredAccounts.has(row.CD_CONTA ?? "")) return;
          requiredAccountMatches += 1;
          const filingReferenceDate = normalizedDate(row.DT_REFER);
          const periodEnd =
            normalizedDate(row.DT_FIM_EXERC) ?? filingReferenceDate;
          const periodStart = normalizedDate(row.DT_INI_EXERC);
          if (!filingReferenceDate || !periodEnd) return;
          const parsedVersion = Number(row.VERSAO ?? "");
          const version = Number.isFinite(parsedVersion) ? parsedVersion : null;
          const periodKey = `${periodEnd}:${periodStart}:${exerciseOrder}:${filingReferenceDate}`;
          const period = periods.get(periodKey) ?? {
            accounts: new Map<string, AccountValue>(),
            periodStart,
            periodEnd,
            filingReferenceDate,
            exerciseOrder,
          };
          const current = period.accounts.get(row.CD_CONTA);
          if (
            !current ||
            (version !== null &&
              (current.version === null || version > current.version))
          ) {
            period.accounts.set(row.CD_CONTA, {
              version,
              value: normalizedValue(row.VL_CONTA, row.ESCALA_MOEDA),
              label: row.DS_CONTA ?? null,
            });
            periods.set(periodKey, period);
          } else if (version === current.version) {
            const rowLabel = row.DS_CONTA ?? "";
            const rowValue = normalizedValue(row.VL_CONTA, row.ESCALA_MOEDA);
            if (current.ambiguous) {
              const labels = current.ambiguousLabels;
              if (
                !labels.some(
                  (label) =>
                    normalizedAccountLabel(label) ===
                    normalizedAccountLabel(rowLabel),
                )
              ) {
                period.accounts.set(row.CD_CONTA, {
                  ...current,
                  ambiguousLabels: [...labels, rowLabel],
                });
                periods.set(periodKey, period);
              }
            } else if (
              current.value !== rowValue ||
              normalizedAccountLabel(current.label ?? undefined) !==
                normalizedAccountLabel(rowLabel)
            ) {
              period.accounts.set(row.CD_CONTA, {
                ...current,
                value: null,
                label: null,
                ambiguous: true,
                ambiguousLabels: [current.label ?? "", rowLabel],
              });
              periods.set(periodKey, period);
            }
          }
          matchedRows += 1;
        };
        file.ondata = (error, data, final) => {
          if (settled) return;
          if (error) {
            settled = true;
            reject(error);
            return;
          }
          pending += decoder.decode(data, { stream: !final });
          const lines = pending.split(/\r?\n/);
          pending = lines.pop()!;
          lines.forEach(consume);
          if (final) {
            pending += decoder.decode();
            if (pending) consume(pending);
            completedFiles += 1;
            activeFiles -= 1;
            settle();
          }
        };
        file.start();
      };
      try {
        const reader = response.body!.getReader();
        while (true) {
          const readStartedAt = Date.now();
          const { done, value } = await reader.read();
          streamWaitMs += Date.now() - readStartedAt;
          if (done) break;
          bytesRead += value.byteLength;
          const unzipStartedAt = Date.now();
          unzip.push(value, false);
          unzipProcessingMs += Date.now() - unzipStartedAt;
        }
        const unzipStartedAt = Date.now();
        unzip.push(new Uint8Array(), true);
        unzipProcessingMs += Date.now() - unzipStartedAt;
        readerDone = true;
        settle();
      } catch (error) {
        if (!settled) {
          settled = true;
          reject(error);
        }
      }
    });
    logger.info("stock_fundamentals_cvm_document_completed", {
      requestId,
      ticker,
      document,
      year,
      matchedRows,
      cnpjMatches,
      cvmCodeMatches,
      latestPeriodMatches,
      requiredAccountMatches,
      completedFiles,
      periods: periods.size,
      httpStatus: response.status,
      timeToHeadersMs,
      streamWaitMs,
      unzipProcessingMs,
      bytesRead,
      durationMs: Date.now() - startedAt,
    });
    const latestByPeriod = new Map<string, PeriodAccounts>();
    for (const period of periods.values()) {
      const key = `${period.periodEnd}:${period.periodStart}:${period.exerciseOrder}`;
      const existing = latestByPeriod.get(key);
      if (
        !existing ||
        existing.filingReferenceDate < period.filingReferenceDate
      )
        latestByPeriod.set(key, period);
    }
    return [...latestByPeriod.values()].map(
      ({
        accounts,
        periodStart,
        periodEnd,
        filingReferenceDate,
        exerciseOrder,
      }) => {
        const netIncome = selectedAccount(
          accounts,
          // Banks, industrial issuers and insurers can publish the bottom line
          // under different CVM codes. The exact label excludes profit before
          // tax, continuing operations and earnings per share.
          ["3.09", "3.11", "3.13"],
          consolidatedNetIncomeLabels,
        );
        const parentNetIncome = selectedAccount(
          accounts,
          ["3.11.01"],
          parentNetIncomeLabels,
        );
        const nonControllingNetIncome = selectedAccount(
          accounts,
          ["3.11.02"],
          nonControllingNetIncomeLabels,
        );
        const equity = selectedAccount(
          accounts,
          ["2.03", "2.07", "2.08"],
          consolidatedEquityLabels,
          true,
        );
        const nonControllingEquity = selectedAccount(
          accounts,
          ["2.03.09"],
          nonControllingEquityLabels,
        );
        return {
          referenceDate: periodEnd,
          periodStart,
          periodEnd,
          periodType:
            document === "DFP" ? ("annual" as const) : ("interim" as const),
          sourceDocument: document,
          exerciseOrder,
          filingReferenceDate,
          periodBasis: normalizedPeriodBasis(document, periodStart, periodEnd),
          isDerived: false,
          revenueVersion: accountVersion(accounts, "3.01"),
          revenueAccountLabel: accountLabel(accounts, "3.01"),
          netIncomeVersion:
            netIncome?.version === null || netIncome === null
              ? null
              : String(netIncome.version),
          netIncomeAccount: netIncome?.code ?? null,
          netIncomeConcept: netIncome ? "consolidated_net_income" : null,
          parentNetIncomeVersion:
            parentNetIncome?.version === null || parentNetIncome === null
              ? null
              : String(parentNetIncome.version),
          parentNetIncomeAccount: parentNetIncome?.code ?? null,
          parentNetIncomeConcept: parentNetIncome
            ? "parent_attributable_net_income"
            : null,
          nonControllingNetIncomeVersion:
            nonControllingNetIncome?.version === null ||
            nonControllingNetIncome === null
              ? null
              : String(nonControllingNetIncome.version),
          nonControllingNetIncomeAccount: nonControllingNetIncome?.code ?? null,
          nonControllingNetIncomeConcept: nonControllingNetIncome
            ? "non_controlling_net_income"
            : null,
          equityVersion:
            equity?.version === null || equity === null
              ? null
              : String(equity.version),
          equityAccount: equity?.code ?? null,
          equityConcept: equity ? "consolidated_equity" : null,
          nonControllingEquityVersion:
            nonControllingEquity?.version === null ||
            nonControllingEquity === null
              ? null
              : String(nonControllingEquity.version),
          nonControllingEquityAccount: nonControllingEquity?.code ?? null,
          nonControllingEquityConcept: nonControllingEquity
            ? "non_controlling_equity"
            : null,
          revenue: accountValue(accounts, "3.01"),
          netIncome: netIncome?.value ?? null,
          parentNetIncome: parentNetIncome?.value ?? null,
          nonControllingNetIncome: nonControllingNetIncome?.value ?? null,
          equity: equity?.value ?? null,
          nonControllingEquity: nonControllingEquity?.value ?? null,
          assets: accountValue(accounts, "1"),
          liabilities: accountValue(accounts, "2"),
          cash: accountValue(accounts, "1.01.01"),
          debt: sumAccountValues(accounts, ["2.01.04", "2.02.01"]),
        };
      },
    );
  }

  async getByTicker({ ticker, cnpj }: { ticker: string; cnpj: string | null }) {
    const requestId = getCurrentRequestId();
    if (!cnpj)
      throw new ApplicationError(
        "Não foi possível associar o ativo a uma companhia registrada na CVM.",
        422,
      );
    const normalizedCnpj = normalizeCnpj(cnpj);
    const issuer = await this.resolveIssuer(normalizedCnpj, ticker);
    const currentYear = new Date().getUTCFullYear();
    // A missing annual balance can make the historical ITR pass request the
    // same archive again when the LTM ROE check needs prior-year balances.
    // Keep one promise per document/year for this issuer refresh so a slow CVM
    // archive is downloaded and parsed only once.
    const documentPromises = new Map<string, Promise<FundamentalPeriod[]>>();
    const readDocumentOnce = (document: "DFP" | "ITR", year: number) => {
      const key = `${document}:${year}`;
      const existing = documentPromises.get(key);
      if (existing) return existing;
      const pending = this.readDocument(
        document,
        year,
        normalizedCnpj,
        issuer.code,
        ticker,
      );
      documentPromises.set(key, pending);
      return pending;
    };
    // A required archive can fail before concurrent reads finish. Drain the
    // other reads before releasing the shared refresh slot to another runner.
    const annualPromise = readDocumentOnce("DFP", currentYear - 1).then(
      (periods) => ({ ok: true, periods }) as const,
      (error: unknown) => ({ ok: false, error }) as const,
    );
    const previousAnnualPromise = Promise.all(
      [currentYear - 2, currentYear - 3, currentYear - 4].map((year) =>
        readDocumentOnce("DFP", year).catch(() => []),
      ),
    );
    const quarterlyPromise = readDocumentOnce("ITR", currentYear).catch(
      (error) => {
        logger.warn("stock_fundamentals_cvm_itr_unavailable", {
          requestId,
          ticker,
          cnpj: normalizedCnpj,
          error,
        });
        return [];
      },
    );
    const [currentAnnual, previousAnnual, quarterly] = await Promise.all([
      annualPromise,
      previousAnnualPromise,
      quarterlyPromise,
    ]);
    if (!currentAnnual.ok) throw currentAnnual.error;
    const annual = [currentAnnual.periods, ...previousAnnual].flat();
    const historicalItrPromise = Promise.all(
      [currentYear - 1, currentYear - 2, currentYear - 3, currentYear - 4]
        .filter((year) => !hasYearEndEquity(annual, year))
        .map((year) =>
          readDocumentOnce("ITR", year).catch((error) => {
            logger.warn("stock_fundamentals_cvm_historical_itr_unavailable", {
              requestId,
              ticker,
              cnpj: normalizedCnpj,
              year,
              error,
            });
            return [];
          }),
        ),
    );
    const previousQuarterlyPromise = needsPriorYearLtmRoeBalances(
      annual,
      quarterly,
    )
      ? readDocumentOnce("ITR", currentYear - 1).catch((error) => {
          logger.warn("stock_fundamentals_cvm_prior_itr_unavailable", {
            requestId,
            ticker,
            cnpj: normalizedCnpj,
            error,
          });
          return [];
        })
      : Promise.resolve([] as FundamentalPeriod[]);
    const [historicalItr, previousQuarterly] = await Promise.all([
      historicalItrPromise,
      previousQuarterlyPromise,
    ]);
    const latestByPeriod = new Map<string, FundamentalPeriod>();
    for (const period of [
      ...annual,
      ...quarterly,
      ...historicalItr.flat(),
      ...previousQuarterly,
    ]) {
      const key = [
        period.sourceDocument,
        period.periodStart ?? "",
        period.periodEnd ?? period.referenceDate,
        period.exerciseOrder,
      ].join(":");
      const existing = latestByPeriod.get(key);
      if (!existing) {
        latestByPeriod.set(key, period);
        continue;
      }
      const filingReferenceDate = period.filingReferenceDate ?? "";
      const existingFilingReferenceDate = existing.filingReferenceDate ?? "";
      if (filingReferenceDate > existingFilingReferenceDate)
        latestByPeriod.set(key, period);
    }
    const periods = [...latestByPeriod.values()].sort((left, right) =>
      right.referenceDate.localeCompare(left.referenceDate),
    );
    if (!periods.length)
      throw new ApplicationError(
        "A CVM não disponibilizou demonstrativos para a companhia identificada.",
        404,
      );
    logger.info("stock_fundamentals_cvm_normalized", {
      requestId,
      ticker,
      cnpj: normalizedCnpj,
      cvmCode: issuer.code,
      periods: periods.length,
    });
    return periods;
  }
}

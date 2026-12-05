import { BrapiRefreshGateService } from "./brapi-refresh-gate.service";
import { CvmArchiveAccessService } from "./cvm-archive-access.service";
import { randomUUID } from "node:crypto";
import {
  CvmValuationInputProvider,
  deriveQuarterlyFlowFacts,
  type ValuationAccountingFactRecord,
  type ValuationDocumentType,
} from "@/backend/providers/cvm-valuation-input.provider";
import {
  CvmShareCapitalProvider,
  type CvmShareCapitalDiagnostics,
  type CvmShareCapitalRecord,
} from "@/backend/providers/cvm-share-capital.provider";
import {
  reconcileShareClassFacts,
  type ShareClassReconciliationRecord,
} from "@/backend/services/screener-share-class-reconciliation";
import { ApplicationError } from "@/backend/errors/application-error";
import {
  BrapiScreenerProvider,
  BrapiScreenerProviderError,
  CvmDfpProvider,
  type BrapiRequestDiagnostic,
  type DfpParseDiagnostics,
  readCvmRegistry,
  type ScreenerFactRecord,
} from "@/backend/providers/screener-data.provider";
import {
  screenerSyncRepository,
  type ScreenerSecurityRecord,
  type ScreenerSyncRepository,
} from "@/backend/repositories/screener-sync.repository";
import { classifyCvmSector } from "@/lib/cvm-sector-classification";
import { logger } from "@/infrastructure/logging/logger";

type BrapiProvider = Pick<BrapiScreenerProvider, "getCatalog" | "getProfile">;
type CvmProvider = {
  getRegistry(): ReturnType<typeof readCvmRegistry>;
  getAnnualFacts(
    year: number,
    registry: Map<string, string>,
    onDiagnostics?: (diagnostics: DfpParseDiagnostics) => void,
  ): Promise<ScreenerFactRecord[]>;
};
type SyncRepository = Pick<
  ScreenerSyncRepository,
  "startRun" | "saveFullSync" | "markFailed"
> &
  Partial<
    Pick<
      ScreenerSyncRepository,
      | "getStatus"
      | "saveValuationFacts"
      | "getShareCapitalFacts"
      | "saveShareClassReconciliations"
    >
  >;

type ValuationProvider = Pick<CvmValuationInputProvider, "getArchive">;

function countBy<T extends string>(values: T[]) {
  return values.reduce<Partial<Record<T, number>>>((counts, value) => {
    counts[value] = (counts[value] ?? 0) + 1;
    return counts;
  }, {});
}

function chooseFact(
  current: ScreenerFactRecord | undefined,
  candidate: ScreenerFactRecord,
) {
  if (!current || candidate.version > current.version) return candidate;
  if (candidate.version < current.version) return current;
  if (candidate.sourceFile !== current.sourceFile)
    return candidate.sourceFile.localeCompare(current.sourceFile) < 0
      ? candidate
      : current;
  return candidate.sourceRow < current.sourceRow ? candidate : current;
}

export class ScreenerSyncService {
  constructor(
    private readonly brapi: BrapiProvider = new BrapiScreenerProvider(),
    private readonly cvm: CvmProvider = {
      getRegistry: readCvmRegistry,
      getAnnualFacts: (year, registry, onDiagnostics) =>
        new CvmDfpProvider().getAnnualFacts(year, registry, onDiagnostics),
    },
    private readonly repository: SyncRepository = screenerSyncRepository,
    private readonly currentYear = () => new Date().getUTCFullYear(),
    private readonly valuationCvm?: ValuationProvider,
    private readonly shareCapitalCvm?: Pick<
      CvmShareCapitalProvider,
      "getAnnualFacts"
    >,
    private readonly cvmArchiveAccess?: Pick<CvmArchiveAccessService, "read">,
    private readonly brapiGate?: Pick<BrapiRefreshGateService, "run">,
  ) {}

  private readCvmArchive<T>(read: () => Promise<T>): Promise<T> {
    return this.cvmArchiveAccess ? this.cvmArchiveAccess.read(read) : read();
  }

  private readBrapi<T>(read: () => Promise<T>): Promise<T> {
    return this.brapiGate ? this.brapiGate.run(read) : read();
  }

  async status() {
    const status = await this.repository.getStatus?.();
    if (!status)
      return {
        hasSuccessfulSync: false,
        latestRun: null,
        lastSuccessfulCompletedAt: null,
      };
    const { hasSuccessfulSync, latestRun } = status;
    if (!latestRun)
      return {
        hasSuccessfulSync,
        latestRun: null,
        lastSuccessfulCompletedAt:
          status.lastSuccessfulCompletedAt?.toISOString() ?? null,
      };

    const errorMessages: Record<string, string> = {
      BRAPI_RATE_LIMIT: "A fonte de cotações atingiu o limite de consultas.",
      CVM_REGISTRY:
        "Não foi possível consultar o cadastro de emissores da CVM.",
      BRAPI_CATALOG: "Não foi possível consultar o catálogo de ativos.",
      BRAPI_PROFILES: "Não foi possível consultar os perfis dos ativos.",
      CVM_DFP:
        "Não foi possível consultar as demonstrações financeiras da CVM.",
      DATABASE_PERSIST: "Não foi possível salvar os dados sincronizados.",
      CVM_VALUATION_ACCOUNTING:
        "Não foi possível consultar componentes contábeis da CVM.",
    };
    const finishedAt = latestRun.completedAt ?? new Date();
    return {
      hasSuccessfulSync,
      lastSuccessfulCompletedAt:
        status.lastSuccessfulCompletedAt?.toISOString() ?? null,
      latestRun: {
        status: latestRun.status,
        startedAt: latestRun.startedAt,
        completedAt: latestRun.completedAt,
        durationMs: Math.max(
          0,
          finishedAt.getTime() - latestRun.startedAt.getTime(),
        ),
        issuerCount: latestRun.issuerCount,
        securityCount: latestRun.securityCount,
        factCount: latestRun.factCount,
        errorMessage: latestRun.errorCode
          ? (errorMessages[latestRun.errorCode] ??
            "A sincronização foi interrompida.")
          : null,
      },
    };
  }
  async sync() {
    const runId = await this.repository.startRun(`screener:${randomUUID()}`);
    let stage = "cvm_registry";
    let profilesConsulted = 0;
    let profileTotal = 0;
    let profileTicker: string | undefined;
    let catalogCount = 0;
    try {
      const registry = await this.readCvmArchive(() => this.cvm.getRegistry());
      stage = "brapi_catalog";
      const catalog = await this.readBrapi(() => this.brapi.getCatalog());
      catalogCount = catalog.length;
      profileTotal = catalog.filter(
        (stock) =>
          stock.active &&
          (stock.subtype === "stock" || stock.subtype === "unit") &&
          !stock.ticker.endsWith("F"),
      ).length;
      const issuers = new Map<
        string,
        typeof registry extends Map<string, infer V> ? V : never
      >();
      const securities: ScreenerSecurityRecord[] = [];
      const baseSecurities = new Map<string, ScreenerSecurityRecord>();
      const fractional: typeof catalog = [];

      for (const stock of catalog) {
        if (
          !stock.active ||
          (stock.subtype !== "stock" && stock.subtype !== "unit")
        )
          continue;
        if (stock.subtype === "stock" && stock.ticker.endsWith("F")) {
          fractional.push(stock);
          continue;
        }
        stage = "brapi_profiles";
        profilesConsulted += 1;
        profileTicker = stock.ticker;
        const profile = await this.readBrapi(() =>
          this.brapi.getProfile(stock.ticker),
        );
        if (
          profile.changed ||
          profile.ticker !== stock.ticker ||
          !profile.cnpj ||
          profile.cnpj.length !== 14
        )
          continue;
        const issuer = registry.get(profile.cnpj);
        if (!issuer || issuer.cnpj !== profile.cnpj) continue;
        issuers.set(issuer.cnpj, issuer);
        const security: ScreenerSecurityRecord = {
          ...stock,
          issuerCnpj: issuer.cnpj,
          baseTicker: null,
        };
        securities.push(security);
        if (stock.subtype === "stock")
          baseSecurities.set(stock.ticker, security);
      }

      for (const alias of fractional) {
        const baseTicker = alias.ticker.slice(0, -1);
        const base = baseSecurities.get(baseTicker);
        if (!base) continue;
        securities.push({
          ...alias,
          issuerCnpj: base.issuerCnpj,
          baseTicker,
        });
      }

      stage = "cvm_dfp";
      const registryByCvmCode = new Map(
        [...issuers.values()].map((issuer) => [issuer.cvmCode, issuer.cnpj]),
      );
      const latestCompletedYear = this.currentYear() - 1;
      const firstYear = latestCompletedYear - 5;
      const factMap = new Map<string, ScreenerFactRecord>();
      let annualDuplicateSuperseded = 0;
      for (let year = firstYear; year <= latestCompletedYear; year += 1) {
        const facts = await this.readCvmArchive(() =>
          this.cvm.getAnnualFacts(year, registryByCvmCode, (diagnostics) => {
            logger.info("screener_dfp_year_diagnostics", {
              runId,
              year,
              ...diagnostics,
            });
          }),
        );
        for (const fact of facts) {
          if (!issuers.has(fact.issuerCnpj)) continue;
          const key = [
            fact.issuerCnpj,
            fact.referenceDate,
            fact.accountCode,
            fact.documentType,
            fact.statementScope,
            fact.exerciseOrder,
          ].join(":");
          const current = factMap.get(key);
          if (current) annualDuplicateSuperseded += 1;
          factMap.set(key, chooseFact(current, fact));
        }
      }
      const facts = [...factMap.values()];
      if (annualDuplicateSuperseded > 0) {
        logger.info("screener_dfp_dedupe_diagnostics", {
          runId,
          discarded: { duplicate_superseded: annualDuplicateSuperseded },
        });
      }
      if (facts.length === 0 && profileTotal > 0) {
        logger.error("screener_dfp_sanity_check_failed", {
          runId,
          stage: "normalized_facts",
          issuerCount: issuers.size,
          expectedProfileCount: profileTotal,
          factCount: 0,
        });
        throw new Error(
          "CVM DFP processing completed without normalized facts",
        );
      }
      let valuationFacts: ValuationAccountingFactRecord[] = [];
      let valuationAccountingStatus: "NOT_CONFIGURED" | "COMPLETED" | "FAILED" =
        this.valuationCvm ? "COMPLETED" : "NOT_CONFIGURED";
      let shareCapitalFacts: CvmShareCapitalRecord[] = [];
      let shareCapitalDiagnostics: CvmShareCapitalDiagnostics | null = null;
      let shareCapitalStatus:
        "NOT_CONFIGURED" | "COMPLETED" | "PARTIAL" | "FAILED" = this
        .shareCapitalCvm
        ? "COMPLETED"
        : "NOT_CONFIGURED";
      if (this.shareCapitalCvm) {
        try {
          const shareCapital = await this.readCvmArchive(() =>
            this.shareCapitalCvm!.getAnnualFacts(
              this.currentYear(),
              new Set(issuers.keys()),
            ),
          );
          shareCapitalFacts = shareCapital.records;
          shareCapitalDiagnostics = shareCapital.diagnostics;
          shareCapitalStatus = shareCapital.diagnostics.ingestionStatus;
        } catch (shareCapitalError) {
          shareCapitalStatus = "FAILED";
          const errorType =
            shareCapitalError instanceof Error &&
            /^[A-Za-z][A-Za-z0-9]{0,39}$/.test(shareCapitalError.name)
              ? shareCapitalError.name
              : "unknown";
          logger.warn("screener_share_capital_ingestion_failed", {
            runId,
            stage: "cvm_share_capital",
            errorType,
          });
        }
      }
      stage = "database_persist";
      const persistence = await this.repository.saveFullSync({
        runId,
        catalogCount: catalog.length,
        profileCount: profilesConsulted,
        issuers: [...issuers.values()],
        securities,
        facts,
        ...(shareCapitalStatus === "COMPLETED" ||
        shareCapitalStatus === "PARTIAL"
          ? { shareCapitalFacts }
          : {}),
      });
      const persistedFacts = persistence.persistedFactCount;
      if (
        facts.length > 0 &&
        (!Number.isFinite(persistedFacts) || persistedFacts !== facts.length)
      ) {
        logger.error("screener_dfp_persist_sanity_check_failed", {
          runId,
          stage: "persisted_fact_keys",
          factCount: facts.length,
          persistedFactCount: persistedFacts,
          missingFactCount: Math.max(0, facts.length - persistedFacts),
        });
        throw new Error("CVM DFP facts were not found after persistence");
      }
      let shareClassReconciliations: ShareClassReconciliationRecord[] = [];
      if (
        shareCapitalStatus === "COMPLETED" ||
        shareCapitalStatus === "PARTIAL"
      ) {
        if (
          !this.repository.getShareCapitalFacts ||
          !this.repository.saveShareClassReconciliations
        )
          throw new Error(
            "CVM share-class reconciliation persistence is unavailable",
          );
        const persistedShareCapitalFacts =
          await this.repository.getShareCapitalFacts(runId);
        const mappedUnitTickers = new Set(
          securities
            .filter((security) => security.subtype === "unit")
            .map((security) => security.ticker),
        );
        shareClassReconciliations = reconcileShareClassFacts(
          securities,
          persistedShareCapitalFacts,
          catalog.filter(
            (instrument) =>
              instrument.active &&
              instrument.subtype === "unit" &&
              !mappedUnitTickers.has(instrument.ticker),
          ),
        );
        await this.repository.saveShareClassReconciliations(
          runId,
          shareClassReconciliations,
        );
      }
      if (this.valuationCvm) {
        stage = "cvm_valuation_accounting";
        try {
          const reportedFacts: ValuationAccountingFactRecord[] = [];
          for (let year = firstYear; year <= this.currentYear(); year += 1) {
            const documentTypes: ValuationDocumentType[] =
              year <= latestCompletedYear ? ["DFP", "ITR"] : ["ITR"];
            for (const documentType of documentTypes) {
              const archiveFacts = await this.readCvmArchive(() =>
                this.valuationCvm!.getArchive(
                  documentType,
                  year,
                  registryByCvmCode,
                ),
              );
              reportedFacts.push(
                ...archiveFacts.filter((fact) => issuers.has(fact.issuerCnpj)),
              );
            }
          }
          valuationFacts = [
            ...reportedFacts,
            ...deriveQuarterlyFlowFacts(reportedFacts),
          ];
          if (!this.repository.saveValuationFacts)
            throw new Error("Valuation accounting persistence is unavailable");
          await this.repository.saveValuationFacts({
            runId,
            facts: valuationFacts,
          });
        } catch (valuationError) {
          valuationAccountingStatus = "FAILED";
          valuationFacts = [];
          const errorType =
            valuationError instanceof Error &&
            /^[A-Za-z][A-Za-z0-9]{0,39}$/.test(valuationError.name)
              ? valuationError.name
              : "unknown";
          logger.error("screener_valuation_accounting_ingestion_failed", {
            runId,
            stage: "cvm_valuation_accounting",
            errorType,
          });
        }
      }
      const shareClassReconciliationSummary = {
        total: shareClassReconciliations.length,
        bySubtype: countBy(
          shareClassReconciliations.map((record) => record.instrumentSubtype),
        ),
        tickerClassStatuses: countBy(
          shareClassReconciliations.map((record) => record.tickerClassStatus),
        ),
        unitCompositionStatuses: countBy(
          shareClassReconciliations.map(
            (record) => record.unitCompositionStatus,
          ),
        ),
        freDocumentAlignmentStatuses: countBy(
          shareClassReconciliations.map(
            (record) => record.freDocumentAlignmentStatus,
          ),
        ),
        crossSourceAlignmentStatuses: countBy(
          shareClassReconciliations.map(
            (record) => record.crossSourceAlignmentStatus,
          ),
        ),
        effectiveDateStatuses: countBy(
          shareClassReconciliations.map((record) => record.effectiveDateStatus),
        ),
        eventHistoryStatuses: countBy(
          shareClassReconciliations.map((record) => record.eventHistoryStatus),
        ),
        treasuryStatuses: countBy(
          shareClassReconciliations.map((record) => record.treasuryStatus),
        ),
      };
      const result = {
        issuers: issuers.size,
        securities: securities.length,
        fractionalAliases: securities.filter(
          (security) => security.baseTicker !== null,
        ).length,
        facts: facts.length,
        persistedFacts,
        valuationAccountingFacts: valuationFacts.length,
        valuationAccountingStatus,
        shareCapitalFacts: shareCapitalFacts.length,
        shareCapitalStatus,
        shareCapitalDiagnostics,
        shareClassReconciliationSummary,
        shareClassTickerMapping: "UNAVAILABLE",
        unitComposition: "UNAVAILABLE",
        eventHistory: "UNAVAILABLE",
        treasuryReconciliation: "UNRECONCILED",
        nonFinancialIssuers: [...issuers.values()].filter(
          (issuer) => classifyCvmSector(issuer.sector) === "non_financial",
        ).length,
      };
      logger.info("screener_sync_completed", {
        runId,
        ...result,
        shareCapitalDiagnostics: shareCapitalDiagnostics
          ? {
              archiveYear: shareCapitalDiagnostics.archiveYear,
              filesRead: shareCapitalDiagnostics.filesRead,
              records: shareCapitalDiagnostics.records,
              documentsMatched: shareCapitalDiagnostics.documentsMatched,
              documentsWithoutMetadata:
                shareCapitalDiagnostics.documentsWithoutMetadata,
              ambiguousDocuments: shareCapitalDiagnostics.ambiguousDocuments,
              treasuryPositionRecords:
                shareCapitalDiagnostics.treasuryPositionRecords,
            }
          : null,
        shareClassReconciliationCount: shareClassReconciliationSummary.total,
      });
      return result;
    } catch (error) {
      const errorCode =
        error instanceof ApplicationError && error.statusCode === 429
          ? "BRAPI_RATE_LIMIT"
          : stage.toUpperCase();
      await this.repository
        .markFailed(runId, errorCode)
        .catch((markFailedError: unknown) => {
          const errorType =
            markFailedError instanceof Error &&
            /^[A-Za-z][A-Za-z0-9]{0,39}$/.test(markFailedError.name)
              ? markFailedError.name
              : "unknown";
          logger.error("screener_sync_failure_recording_failed", {
            runId,
            stage: "mark_failed",
            errorType,
          });
        });
      const diagnostic =
        error instanceof BrapiScreenerProviderError
          ? error.diagnostic
          : error instanceof Error && "diagnostic" in error
            ? (error as Error & { diagnostic?: BrapiRequestDiagnostic })
                .diagnostic
            : undefined;
      logger.error("screener_sync_failed", {
        runId,
        stage,
        errorType: error instanceof Error ? error.name : "unknown",
        ...(stage === "brapi_catalog" ? { catalogCount } : {}),
        ...(stage === "brapi_profiles"
          ? {
              profilesAttempted: profilesConsulted,
              profilesTotal: profileTotal,
              ticker: profileTicker,
            }
          : {}),
        ...(diagnostic
          ? {
              externalEndpoint: diagnostic.endpoint,
              externalStatus: diagnostic.status,
              durationMs: diagnostic.durationMs,
              externalErrorType: diagnostic.errorType,
              failureKind: diagnostic.failureKind,
              ...(diagnostic.page === undefined
                ? {}
                : { externalPage: diagnostic.page }),
              ...(diagnostic.responseShape
                ? { responseShape: diagnostic.responseShape }
                : {}),
              ...(diagnostic.validationIssues
                ? { validationIssues: diagnostic.validationIssues }
                : {}),
            }
          : {}),
      });
      if (error instanceof ApplicationError) throw error;
      const friendlyError = new ApplicationError(
        "A sincronização do screener falhou. Uma nova execução completa pode ser iniciada manualmente.",
        502,
      );
      Object.defineProperty(friendlyError, "cause", {
        value: error,
        enumerable: false,
      });
      throw friendlyError;
    }
  }
}

export const screenerSyncService = new ScreenerSyncService(
  undefined,
  undefined,
  undefined,
  undefined,
  new CvmValuationInputProvider(),
  new CvmShareCapitalProvider(),
  new CvmArchiveAccessService(),
  new BrapiRefreshGateService(),
);

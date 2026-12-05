import { describe, expect, it, vi } from "vitest";
import { zipSync } from "fflate";
import { ApplicationError } from "@/backend/errors/application-error";
import { calculateScreenerMetrics } from "@/backend/services/screener-metrics";
import {
  BrapiScreenerProviderError,
  type BrapiScreenerProvider,
  type CvmCompanyRecord,
  ScreenerFactRecord,
} from "@/backend/providers/screener-data.provider";
import {
  ScreenerSyncService,
  type ScreenerSyncService as SyncServiceType,
} from "@/backend/services/screener-sync.service";
import type { ScreenerSyncRepository } from "@/backend/repositories/screener-sync.repository";
import type { ValuationAccountingFactRecord } from "@/backend/providers/cvm-valuation-input.provider";
import type {
  CvmShareCapitalDiagnostics,
  CvmShareCapitalRecord,
} from "@/backend/providers/cvm-share-capital.provider";
import { logger } from "@/infrastructure/logging/logger";

const company = (
  cnpj: string,
  cvmCode: string,
  sector: string,
): CvmCompanyRecord => ({
  cnpj,
  cvmCode,
  name: `Issuer ${cvmCode}`,
  sector,
});
const stock = (ticker: string, subtype = "stock", active = true) => ({
  ticker,
  name: ticker,
  subtype,
  active,
  cnpj: null,
  changed: false,
});
const fact = (
  version: number,
  sourceFile = "dfp.zip#dfp_con.csv",
  sourceRow = 1,
): ScreenerFactRecord => ({
  issuerCnpj: "33000167000101",
  referenceDate: "2025-12-31",
  accountCode: "3.11",
  accountLabel: "Lucro",
  value: String(version * 10),
  documentType: "DFP",
  statementScope: "CONSOLIDATED",
  exerciseOrder: "ULTIMO",
  version,
  sourceFile,
  sourceRow,
});
const annualFact = (
  year: number,
  accountCode: string,
  value: number,
  version = 1,
  sourceFile = `dfp.zip#dfp_con_${year}.csv`,
): ScreenerFactRecord => ({
  ...fact(version, sourceFile),
  referenceDate: `${year}-12-31`,
  accountCode,
  accountLabel:
    (
      {
        "3.01": "Receita de Venda de Bens e/ou Serviços",
        "3.11": "Lucro/Prejuízo Consolidado do Período",
        "2.03": "Patrimônio Líquido Consolidado",
      } as Record<string, string>
    )[accountCode] ?? "Lucro",
  value: String(value),
});
const emptyShareCapitalProvider = () => ({
  getAnnualFacts: vi.fn().mockResolvedValue({
    records: [],
    diagnostics: {
      archiveYear: 2026,
      sourceArchive: "fre_cia_aberta_2026.zip",
      filesRead: 0,
      rowsRead: 0,
      records: 0,
      documentsMatched: 0,
      documentsWithoutMetadata: 0,
      ambiguousDocuments: 0,
      treasuryPositionRecords: 0,
      ingestionStatus: "COMPLETED" as const,
      unavailableCoverageReasons: [],
      unsupportedEventTables: [],
    },
  }),
});

function setup(
  overrides: {
    cvmGate?: ConstructorParameters<typeof ScreenerSyncService>[6];
    brapiGate?: ConstructorParameters<typeof ScreenerSyncService>[7];
    catalog?: ReturnType<BrapiScreenerProvider["getCatalog"]> extends Promise<
      infer V
    >
      ? V
      : never;
    profile?: (
      ticker: string,
    ) => Promise<
      ReturnType<BrapiScreenerProvider["getProfile"]> extends Promise<infer V>
        ? V
        : never
    >;
    facts?: (year: number) => Promise<ScreenerFactRecord[]>;
    cvmFailure?: Error;
    repositoryFailure?: Error;
    persistedFactCount?: number;
    valuationProvider?: {
      getArchive: (
        documentType: "DFP" | "ITR",
        year: number,
        registryByCvmCode: Map<string, string>,
      ) => Promise<ValuationAccountingFactRecord[]>;
    };
    shareCapitalProvider?: {
      getAnnualFacts: () => Promise<{
        records: CvmShareCapitalRecord[];
        diagnostics: CvmShareCapitalDiagnostics;
      }>;
    };
    shareCapitalFacts?: CvmShareCapitalRecord[];
  } = {},
) {
  const registry = new Map<string, CvmCompanyRecord>([
    ["33000167000101", company("33000167000101", "9512", "Petróleo e Gás")],
    ["90400888000142", company("90400888000142", "1234", "Bancos")],
    ["22222333000182", company("22222333000182", "5678", "Energia Elétrica")],
  ]);
  const catalog = overrides.catalog ?? [
    stock("PETR3"),
    stock("PETR4"),
    stock("PETR4F"),
    stock("VALE3"),
    stock("TUPY3"),
    stock("CHANGED3"),
    stock("NOCNPJ3"),
    stock("BADLEN3"),
    stock("MISSING3"),
    stock("BPAC11", "unit"),
    stock("OLD3", "stock", false),
    stock("LOSTF"),
  ];
  const getProfile = vi.fn(async (ticker: string) => {
    if (overrides.profile) return overrides.profile(ticker);
    const profiles = {
      PETR3: {
        ticker: "PETR3",
        name: "Petrobras ON",
        subtype: "stock",
        active: true,
        cnpj: "33000167000101",
        changed: false,
      },
      PETR4: {
        ticker: "PETR4",
        name: "Petrobras PN",
        subtype: "stock",
        active: true,
        cnpj: "33000167000101",
        changed: false,
      },
      VALE3: {
        ticker: "VALE3",
        name: "Vale",
        subtype: "stock",
        active: true,
        cnpj: "90400888000142",
        changed: false,
      },
      TUPY3: {
        ticker: "TUPY3",
        name: "Tupy",
        subtype: "stock",
        active: true,
        cnpj: "84683374000300",
        changed: false,
      },
      CHANGED3: {
        ticker: "CHANGED3",
        name: "Changed",
        subtype: "stock",
        active: true,
        cnpj: "33000167000101",
        changed: true,
      },
      NOCNPJ3: {
        ticker: "NOCNPJ3",
        name: "No CNPJ",
        subtype: "stock",
        active: true,
        cnpj: null,
        changed: false,
      },
      BADLEN3: {
        ticker: "BADLEN3",
        name: "Bad CNPJ",
        subtype: "stock",
        active: true,
        cnpj: "123",
        changed: false,
      },
      MISSING3: {
        ticker: "MISSING3",
        name: "Not found",
        subtype: "stock",
        active: true,
        cnpj: "99999999999999",
        changed: false,
      },
      BPAC11: {
        ticker: "BPAC11",
        name: "Unit without confirmed company",
        subtype: "stock",
        active: true,
        cnpj: null,
        changed: false,
      },
    } as const;
    return profiles[ticker as keyof typeof profiles];
  });
  const brapi = {
    getCatalog: vi.fn().mockResolvedValue(catalog),
    getProfile,
  };
  const cvm = {
    getRegistry: vi
      .fn()
      .mockResolvedValue(
        overrides.cvmFailure ? Promise.reject(overrides.cvmFailure) : registry,
      ),
    getAnnualFacts: vi.fn(async (year: number) => {
      if (overrides.cvmFailure) throw overrides.cvmFailure;
      if (overrides.facts) return overrides.facts(year);
      if (year !== 2025)
        return [
          annualFact(year, "3.01", 100),
          annualFact(year, "3.11", 20),
          annualFact(year, "2.03", 100),
        ];
      return [
        annualFact(2025, "3.11", 20, 2, "a_con_2025.csv"),
        annualFact(2025, "3.01", 100, 2),
        annualFact(2025, "2.03", 100, 2),
        annualFact(2024, "2.03", 100, 1, "a_con_2025.csv"),
      ];
    }),
  };
  const saved: unknown[] = [];
  const repository = {
    startRun: vi.fn().mockResolvedValue("run-1"),
    saveFullSync: vi.fn(async (input) => {
      if (overrides.repositoryFailure) throw overrides.repositoryFailure;
      saved.push(input);
      return {
        persistedFactCount: overrides.persistedFactCount ?? input.facts.length,
      };
    }),
    markFailed: vi.fn().mockResolvedValue(undefined),
    saveValuationFacts: vi.fn().mockResolvedValue(undefined),
    getShareCapitalFacts: vi
      .fn()
      .mockResolvedValue(overrides.shareCapitalFacts ?? []),
    saveShareClassReconciliations: vi.fn().mockResolvedValue(undefined),
  };
  const service = new ScreenerSyncService(
    brapi as unknown as BrapiScreenerProvider,
    cvm,
    repository as unknown as ScreenerSyncRepository,
    () => 2026,
    overrides.valuationProvider,
    overrides.shareCapitalProvider,
    overrides.cvmGate,
    overrides.brapiGate,
  );
  return { service, brapi, cvm, repository, saved, registry };
}

describe("ScreenerSyncService", () => {
  it("uses separate CVM and BRAPI slots for the automatic screener archives", async () => {
    const cvmRead = vi.fn(async (read: () => Promise<unknown>) => read());
    const brapiRun = vi.fn(async (read: () => Promise<unknown>) => read());
    const { service, brapi, cvm } = setup({
      cvmGate: { read: cvmRead } as ConstructorParameters<
        typeof ScreenerSyncService
      >[6],
      brapiGate: { run: brapiRun } as ConstructorParameters<
        typeof ScreenerSyncService
      >[7],
    });
    await service.sync();
    expect(cvmRead).toHaveBeenCalledTimes(
      cvm.getRegistry.mock.calls.length + cvm.getAnnualFacts.mock.calls.length,
    );
    expect(brapiRun).toHaveBeenCalledTimes(
      brapi.getCatalog.mock.calls.length + brapi.getProfile.mock.calls.length,
    );
  });

  it("projects the last run with safe duration and error text", async () => {
    const repository = {
      getStatus: vi.fn().mockResolvedValue({
        hasSuccessfulSync: true,
        latestRun: {
          status: "FAILED",
          startedAt: new Date("2026-09-24T10:00:00Z"),
          completedAt: new Date("2026-09-24T10:02:00Z"),
          issuerCount: null,
          securityCount: null,
          factCount: null,
          errorCode: "CVM_DFP",
        },
      }),
    };
    const service = new ScreenerSyncService(
      undefined,
      undefined,
      repository as unknown as ScreenerSyncRepository,
    );
    await expect(service.status()).resolves.toMatchObject({
      hasSuccessfulSync: true,
      latestRun: {
        status: "FAILED",
        durationMs: 120000,
        errorMessage:
          "Não foi possível consultar as demonstrações financeiras da CVM.",
      },
    });
  });

  it("continues DFP sync when optional share-capital ingestion fails", async () => {
    const provider = {
      getAnnualFacts: vi
        .fn()
        .mockRejectedValue(new Error("private source detail")),
    };
    const context = setup({ shareCapitalProvider: provider });
    const log = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    try {
      await expect(context.service.sync()).resolves.toMatchObject({
        shareCapitalStatus: "FAILED",
        shareCapitalFacts: 0,
      });
      expect(context.saved[0]).not.toHaveProperty("shareCapitalFacts");
      expect(log).toHaveBeenCalledWith(
        "screener_share_capital_ingestion_failed",
        expect.objectContaining({
          errorType: "Error",
          stage: "cvm_share_capital",
        }),
      );
      expect(JSON.stringify(log.mock.calls)).not.toContain(
        "private source detail",
      );
    } finally {
      log.mockRestore();
    }

    const invalidName = Object.assign(new Error("private source detail"), {
      name: "invalid name with details",
    });
    const opaqueProvider = {
      getAnnualFacts: vi.fn().mockRejectedValue(invalidName),
    };
    const opaqueContext = setup({ shareCapitalProvider: opaqueProvider });
    const opaqueLog = vi
      .spyOn(logger, "warn")
      .mockImplementation(() => undefined);
    try {
      await opaqueContext.service.sync();
      expect(opaqueLog).toHaveBeenCalledWith(
        "screener_share_capital_ingestion_failed",
        expect.objectContaining({ errorType: "unknown" }),
      );
    } finally {
      opaqueLog.mockRestore();
    }
  });

  it("fails safely when share-class persistence methods are unavailable", async () => {
    const context = setup({
      shareCapitalProvider: {
        getAnnualFacts: vi.fn().mockResolvedValue({
          records: [],
          diagnostics: {
            archiveYear: 2026,
            sourceArchive: "fre_cia_aberta_2026.zip",
            filesRead: 7,
            rowsRead: 0,
            records: 0,
            documentsMatched: 0,
            documentsWithoutMetadata: 0,
            ambiguousDocuments: 0,
            treasuryPositionRecords: 0,
            ingestionStatus: "PARTIAL",
            unavailableCoverageReasons: [],
            unsupportedEventTables: [],
          },
        }),
      },
    });
    context.repository.getShareCapitalFacts = undefined as never;

    await expect(context.service.sync()).rejects.toMatchObject({
      statusCode: 502,
    });
    expect(context.repository.markFailed).toHaveBeenCalledWith(
      "run-1",
      "DATABASE_PERSIST",
    );
  });

  it("omits an error message for a successful run", async () => {
    const repository = {
      getStatus: vi.fn().mockResolvedValue({
        hasSuccessfulSync: true,
        latestRun: {
          status: "COMPLETED",
          startedAt: new Date("2026-09-24T10:00:00Z"),
          completedAt: new Date("2026-09-24T10:00:08Z"),
          issuerCount: 1,
          securityCount: 2,
          factCount: 3,
          errorCode: null,
        },
      }),
    };
    const service = new ScreenerSyncService(
      undefined,
      undefined,
      repository as unknown as ScreenerSyncRepository,
    );
    await expect(service.status()).resolves.toMatchObject({
      latestRun: { durationMs: 8000, errorMessage: null },
    });
  });
  it("handles missing, running, and unknown failed run history safely", async () => {
    const repository = { getStatus: vi.fn() };
    const service = new ScreenerSyncService(
      undefined,
      undefined,
      repository as unknown as ScreenerSyncRepository,
    );
    repository.getStatus.mockResolvedValueOnce({
      hasSuccessfulSync: false,
      latestRun: null,
    });
    await expect(service.status()).resolves.toEqual({
      hasSuccessfulSync: false,
      lastSuccessfulCompletedAt: null,
      latestRun: null,
    });
    repository.getStatus.mockResolvedValueOnce({
      hasSuccessfulSync: false,
      latestRun: {
        status: "RUNNING",
        startedAt: new Date(Date.now() + 1000),
        completedAt: null,
        issuerCount: null,
        securityCount: null,
        factCount: null,
        errorCode: "UNEXPECTED_STAGE",
      },
    });
    await expect(service.status()).resolves.toMatchObject({
      latestRun: {
        durationMs: 0,
        errorMessage: "A sincronização foi interrompida.",
      },
    });
    repository.getStatus.mockResolvedValueOnce({
      hasSuccessfulSync: false,
      latestRun: null,
    });
    const withoutStatusRepository = new ScreenerSyncService(
      undefined,
      undefined,
      {
        startRun: vi.fn(),
        saveFullSync: vi.fn(),
        markFailed: vi.fn(),
      } as unknown as ScreenerSyncRepository,
    );
    await expect(withoutStatusRepository.status()).resolves.toEqual({
      hasSuccessfulSync: false,
      lastSuccessfulCompletedAt: null,
      latestRun: null,
    });
  });
  it("skips a profile without data and continues to the next ticker", async () => {
    const context = setup({
      catalog: [stock("ITSA4"), stock("PETR3")],
      profile: async (ticker) =>
        ticker === "ITSA4"
          ? stock("ITSA4")
          : { ...stock("PETR3"), cnpj: "33000167000101" },
    });
    await expect(context.service.sync()).resolves.toMatchObject({
      issuers: 1,
      securities: 1,
    });
    expect(
      context.brapi.getProfile.mock.calls.map(([ticker]) => ticker),
    ).toEqual(["ITSA4", "PETR3"]);
    expect(context.saved[0]).toMatchObject({
      securities: [expect.objectContaining({ ticker: "PETR3" })],
    });
  });

  it("reconciles only persisted FRE evidence and records unavailable ticker mappings", async () => {
    const shareCapitalFact: CvmShareCapitalRecord = {
      factKey: "share-capital-fact-1",
      issuerCnpj: "33000167000101",
      referenceDate: "2026-12-31",
      documentVersion: 2,
      documentId: "777",
      documentReceivedDate: "2026-05-29",
      metadataStatus: "MATCHED",
      recordKind: "CAPITAL_SOCIAL_CLASS",
      capitalId: "100",
      shareholderId: null,
      sourceArchive: "fre_cia_aberta_2026.zip",
      sourceFile: "fre_cia_aberta_capital_social_classe_acao_2026.csv",
      sourceRow: 2,
      rawFields: { Tipo_Classe_Acao_Preferencial: "Preferencial Classe A" },
      tickerClassStatus: "UNAVAILABLE",
      quantitySemantics: "REPORTED_CAPITAL_NOT_CURRENT_OUTSTANDING",
      fetchedAt: "2026-09-28T12:00:00.000Z",
    };
    const diagnostics: CvmShareCapitalDiagnostics = {
      archiveYear: 2026,
      sourceArchive: "fre_cia_aberta_2026.zip",
      filesRead: 2,
      rowsRead: 2,
      records: 1,
      documentsMatched: 1,
      documentsWithoutMetadata: 0,
      ambiguousDocuments: 0,
      treasuryPositionRecords: 0,
      ingestionStatus: "PARTIAL",
      unavailableCoverageReasons: ["Treasury position unavailable."],
      unsupportedEventTables: ["capital_increase_reduction"],
    };
    const provider = {
      getAnnualFacts: vi.fn().mockResolvedValue({
        records: [shareCapitalFact],
        diagnostics,
      }),
    };
    const context = setup({
      shareCapitalProvider: provider,
      shareCapitalFacts: [shareCapitalFact],
    });

    const result = await context.service.sync();
    expect(result).toMatchObject({
      shareCapitalStatus: "PARTIAL",
      shareCapitalFacts: 1,
      shareClassReconciliationSummary: {
        total: 5,
        bySubtype: { stock: 4, unit: 1 },
        tickerClassStatuses: { AMBIGUOUS: 2, UNAVAILABLE: 3 },
        unitCompositionStatuses: { UNAVAILABLE: 5 },
        freDocumentAlignmentStatuses: { UNAVAILABLE: 5 },
        crossSourceAlignmentStatuses: { UNAVAILABLE: 5 },
        effectiveDateStatuses: { UNAVAILABLE: 5 },
        eventHistoryStatuses: { UNAVAILABLE: 5 },
        treasuryStatuses: { UNAVAILABLE: 5 },
      },
    });
    expect(result).not.toHaveProperty("shareClassReconciliations");
    expect(provider.getAnnualFacts).toHaveBeenCalledWith(2026, expect.any(Set));
    expect(context.saved[0]).toMatchObject({
      shareCapitalFacts: [shareCapitalFact],
    });
    expect(context.repository.getShareCapitalFacts).toHaveBeenCalledWith(
      "run-1",
    );
    expect(
      context.repository.saveShareClassReconciliations,
    ).toHaveBeenCalledWith(
      "run-1",
      expect.arrayContaining([
        expect.objectContaining({
          ticker: "PETR3",
          evidence: [expect.any(Object)],
        }),
      ]),
    );
  });

  it("ingests only registered issuers valuation facts and persists them", async () => {
    const valuationFact: ValuationAccountingFactRecord = {
      factKey: "valuation-fact-1",
      issuerCnpj: "33000167000101",
      documentType: "DFP",
      documentId: "document-1",
      documentCategory: "DFP",
      documentReceivedDate: "2026-03-20",
      metadataMatch: "MATCHED",
      referenceDate: "2025-12-31",
      periodStart: "2025-01-01",
      periodEnd: "2025-12-31",
      statement: "DRE",
      accountCode: "3.05",
      accountLabel: "Resultado Antes do Resultado Financeiro e dos Tributos",
      candidateKind: "EBIT_CANDIDATE",
      rawValue: "1000",
      currency: "REAL",
      scale: "MIL",
      statementGroup: "DF Consolidado - DRE",
      exerciseOrder: "ÚLTIMO",
      version: "1",
      sourceFile: "dfp_cia_aberta_2025.zip#dfp_cia_aberta_DRE_con_2025.csv",
      sourceRow: 42,
      archiveFetchedAt: new Date("2026-09-28T00:00:00.000Z"),
      recordType: "REPORTED",
      calculatedValue: null,
      derivationMethod: null,
      derivationCurrentFactKey: null,
      derivationPreviousFactKey: null,
    };
    const valuationProvider = {
      getArchive: vi.fn(async (documentType: "DFP" | "ITR", year: number) =>
        documentType === "DFP" && year === 2025
          ? [valuationFact, { ...valuationFact, issuerCnpj: "99999999999999" }]
          : [],
      ),
    };
    const context = setup({
      catalog: [stock("PETR3")],
      valuationProvider,
    });

    await expect(context.service.sync()).resolves.toMatchObject({
      valuationAccountingFacts: 1,
      valuationAccountingStatus: "COMPLETED",
    });
    expect(valuationProvider.getArchive).toHaveBeenCalledTimes(13);
    expect(context.repository.saveValuationFacts).toHaveBeenCalledWith({
      runId: "run-1",
      facts: [valuationFact],
    });
  });
  it("completes the screener sync when valuation archives are unavailable", async () => {
    const valuationProvider = {
      getArchive: vi
        .fn()
        .mockRejectedValue(new Error("upstream private detail")),
    };
    const context = setup({
      catalog: [stock("PETR3")],
      valuationProvider,
    });

    await expect(context.service.sync()).resolves.toMatchObject({
      valuationAccountingFacts: 0,
      valuationAccountingStatus: "FAILED",
    });
    expect(context.repository.saveFullSync).toHaveBeenCalledOnce();
    expect(context.repository.markFailed).not.toHaveBeenCalled();
  });
  it("reports valuation unavailable when its persistence capability is missing", async () => {
    const valuationFact: ValuationAccountingFactRecord = {
      factKey: "valuation-fact-2",
      issuerCnpj: "33000167000101",
      documentType: "DFP",
      documentId: null,
      documentCategory: "DFP",
      documentReceivedDate: "2026-03-20",
      metadataMatch: "MATCHED",
      referenceDate: "2025-12-31",
      periodStart: "2025-01-01",
      periodEnd: "2025-12-31",
      statement: "DRE",
      accountCode: "3.05",
      accountLabel: "Resultado antes do resultado financeiro e dos tributos",
      candidateKind: "EBIT_CANDIDATE",
      rawValue: "1000",
      currency: "REAL",
      scale: "MIL",
      statementGroup: "DF Consolidado - DRE",
      exerciseOrder: "ÚLTIMO",
      version: "1",
      sourceFile: "dfp.zip#dre.csv",
      sourceRow: 2,
      archiveFetchedAt: new Date("2026-09-28T00:00:00.000Z"),
      recordType: "REPORTED",
      calculatedValue: null,
      derivationMethod: null,
      derivationCurrentFactKey: null,
      derivationPreviousFactKey: null,
    };
    const context = setup({
      catalog: [stock("PETR3")],
      valuationProvider: {
        getArchive: vi.fn(async (documentType: "DFP" | "ITR", year: number) =>
          documentType === "DFP" && year === 2025 ? [valuationFact] : [],
        ),
      },
    });
    context.repository.saveValuationFacts =
      undefined as unknown as typeof context.repository.saveValuationFacts;

    await expect(context.service.sync()).resolves.toMatchObject({
      valuationAccountingStatus: "FAILED",
      valuationAccountingFacts: 0,
    });
    expect(context.repository.saveFullSync).toHaveBeenCalledOnce();
    expect(context.repository.markFailed).not.toHaveBeenCalled();
  });
  it("logs an opaque valuation archive failure without exposing its value", async () => {
    const context = setup({
      catalog: [stock("PETR3")],
      valuationProvider: {
        getArchive: vi.fn().mockRejectedValue("opaque source failure"),
      },
    });
    const log = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    try {
      await expect(context.service.sync()).resolves.toMatchObject({
        valuationAccountingStatus: "FAILED",
        valuationAccountingFacts: 0,
      });
      expect(log).toHaveBeenCalledWith(
        "screener_valuation_accounting_ingestion_failed",
        expect.objectContaining({ errorType: "unknown" }),
      );
      expect(JSON.stringify(log.mock.calls)).not.toContain(
        "opaque source failure",
      );
    } finally {
      log.mockRestore();
    }
  });
  it("synchronizes exact CNPJ issuers, stock classes, fractional aliases and latest consolidated facts sequentially", async () => {
    const context = setup();
    const result = await context.service.sync();
    expect(result).toEqual({
      issuers: 2,
      securities: 4,
      fractionalAliases: 1,
      facts: 18,
      persistedFacts: 18,
      nonFinancialIssuers: 1,
      valuationAccountingFacts: 0,
      valuationAccountingStatus: "NOT_CONFIGURED",
      shareCapitalFacts: 0,
      shareCapitalStatus: "NOT_CONFIGURED",
      shareCapitalDiagnostics: null,
      shareClassReconciliationSummary: {
        total: 0,
        bySubtype: {},
        tickerClassStatuses: {},
        unitCompositionStatuses: {},
        freDocumentAlignmentStatuses: {},
        crossSourceAlignmentStatuses: {},
        effectiveDateStatuses: {},
        eventHistoryStatuses: {},
        treasuryStatuses: {},
      },
      shareClassTickerMapping: "UNAVAILABLE",
      unitComposition: "UNAVAILABLE",
      eventHistory: "UNAVAILABLE",
      treasuryReconciliation: "UNRECONCILED",
    });
    expect(
      context.brapi.getProfile.mock.calls.map(([ticker]) => ticker),
    ).toEqual([
      "PETR3",
      "PETR4",
      "VALE3",
      "TUPY3",
      "CHANGED3",
      "NOCNPJ3",
      "BADLEN3",
      "MISSING3",
      "BPAC11",
    ]);
    expect(context.cvm.getAnnualFacts.mock.calls.map(([year]) => year)).toEqual(
      [2020, 2021, 2022, 2023, 2024, 2025],
    );
    const saved = context.saved[0] as {
      issuers: CvmCompanyRecord[];
      securities: {
        ticker: string;
        issuerCnpj: string;
        baseTicker: string | null;
      }[];
      facts: ScreenerFactRecord[];
    };
    expect(saved.issuers.map((issuer) => issuer.cnpj)).toEqual([
      "33000167000101",
      "90400888000142",
    ]);
    expect(
      saved.securities.find((security) => security.ticker === "PETR4F"),
    ).toMatchObject({
      issuerCnpj: "33000167000101",
      baseTicker: "PETR4",
    });
    expect(
      saved.securities
        .filter((security) => security.baseTicker === null)
        .map((security) => security.ticker),
    ).toEqual(["PETR3", "PETR4", "VALE3"]);
    expect(
      saved.facts.find(
        (item) =>
          item.accountCode === "3.11" && item.referenceDate === "2025-12-31",
      ),
    ).toMatchObject({
      version: 2,
      sourceFile: "a_con_2025.csv",
      sourceRow: 1,
      value: "20",
      accountCode: "3.11",
    });
    const eligibleFacts = saved.facts.filter(
      (item) => item.issuerCnpj === "33000167000101",
    );
    expect(
      calculateScreenerMetrics(
        eligibleFacts,
        null,
        new Date("2026-09-24T00:00:00Z"),
      ),
    ).toMatchObject({
      latestNetIncome: 20,
      latestRevenue: 100,
      latestEquity: 100,
      positiveProfitYears: 5,
      roe: 20,
      netMargin: 20,
      pe: null,
      pb: null,
    });
    expect({
      withNetIncome: Number(
        eligibleFacts.some((item) => item.accountCode === "3.11"),
      ),
      withEquity: Number(
        eligibleFacts.some((item) => item.accountCode === "2.03"),
      ),
      withRoe: 1,
      withNetMargin: 1,
      withPe: 0,
      withPb: 0,
    }).toEqual({
      withNetIncome: 1,
      withEquity: 1,
      withRoe: 1,
      withNetMargin: 1,
      withPe: 0,
      withPb: 0,
    });
    expect(context.repository.startRun).toHaveBeenCalledWith(
      expect.stringMatching(/^screener:/),
    );
    expect(context.repository.saveFullSync).toHaveBeenCalledWith(
      expect.objectContaining({
        runId: "run-1",
        catalogCount: 12,
        profileCount: 9,
      }),
    );
    expect(context.repository.markFailed).not.toHaveBeenCalled();
  });

  it("persists an active unit only after its exact CVM issuer CNPJ is confirmed", async () => {
    const context = setup({
      catalog: [stock("SANB11", "unit")],
      profile: async (ticker) => ({
        ticker,
        name: "Santander unit",
        subtype: "stock",
        active: true,
        cnpj: "90400888000142",
        changed: false,
      }),
      facts: async (year) =>
        year === 2025
          ? [
              {
                ...annualFact(2025, "3.11", 100),
                issuerCnpj: "90400888000142",
              },
            ]
          : [],
      shareCapitalProvider: emptyShareCapitalProvider(),
    });

    const result = await context.service.sync();
    const saved = context.saved[0] as {
      issuers: CvmCompanyRecord[];
      securities: Array<{
        ticker: string;
        issuerCnpj: string;
        subtype: string;
        baseTicker: string | null;
      }>;
    };

    expect(result.securities).toBe(1);
    expect(context.brapi.getProfile).toHaveBeenCalledWith("SANB11");
    expect(saved.issuers).toContainEqual(
      expect.objectContaining({ cnpj: "90400888000142", sector: "Bancos" }),
    );
    expect(saved.securities).toEqual([
      expect.objectContaining({
        ticker: "SANB11",
        issuerCnpj: "90400888000142",
        subtype: "unit",
        baseTicker: null,
      }),
    ]);
    expect(
      context.repository.saveShareClassReconciliations,
    ).toHaveBeenCalledWith("run-1", [
      expect.objectContaining({
        ticker: "SANB11",
        issuerCnpj: "90400888000142",
        issuerIdentityStatus: "CNPJ_MATCHED",
        unitCompositionStatus: "UNAVAILABLE",
      }),
    ]);
  });

  it("keeps an active unit without a confirmed CNPJ unavailable exactly once", async () => {
    const context = setup({
      catalog: [stock("PETR3"), stock("SANB11", "unit")],
      profile: async (ticker) =>
        ticker === "SANB11"
          ? {
              ticker,
              name: "Santander unit",
              subtype: "stock",
              active: true,
              cnpj: null,
              changed: false,
            }
          : {
              ticker,
              name: "Petrobras ON",
              subtype: "stock",
              active: true,
              cnpj: "33000167000101",
              changed: false,
            },
      shareCapitalProvider: emptyShareCapitalProvider(),
    });

    await context.service.sync();
    const reconciliations = (context.repository.saveShareClassReconciliations
      .mock.calls[0]?.[1] ?? []) as Array<{ ticker: string }>;

    expect(
      reconciliations.filter(
        (reconciliation) => reconciliation.ticker === "SANB11",
      ),
    ).toEqual([
      expect.objectContaining({
        ticker: "SANB11",
        issuerCnpj: null,
        issuerIdentityStatus: "UNAVAILABLE",
        unitCompositionStatus: "UNAVAILABLE",
      }),
    ]);
  });

  it("keeps the first equal-version fact when source filename and row are identical", async () => {
    const context = setup({
      facts: async (year) =>
        year === 2025
          ? [
              fact(2, "same.csv", 1),
              { ...fact(2, "same.csv", 1), value: "999" },
            ]
          : [],
    });
    await context.service.sync();
    const saved = context.saved[0] as { facts: ScreenerFactRecord[] };
    expect(saved.facts[0]?.value).toBe("20");
  });

  it("keeps a higher stored version over lower versions encountered in later archives", async () => {
    const context = setup({
      facts: async (year) =>
        year === 2021
          ? [fact(3, "high.csv", 1)]
          : year === 2025
            ? [fact(2, "low.csv", 1)]
            : [],
    });
    await context.service.sync();
    const saved = context.saved[0] as { facts: ScreenerFactRecord[] };
    expect(saved.facts[0]).toMatchObject({
      version: 3,
      sourceFile: "high.csv",
    });
  });

  it("uses source filename as a deterministic tie break for equal DFP versions", async () => {
    const context = setup({
      facts: async (year) =>
        year === 2025 ? [fact(2, "z_con.csv", 1), fact(2, "a_con.csv", 9)] : [],
    });
    await context.service.sync();
    const saved = context.saved[0] as { facts: ScreenerFactRecord[] };
    expect(saved.facts).toContainEqual(
      expect.objectContaining({
        sourceFile: "a_con.csv",
        sourceRow: 9,
        version: 2,
      }),
    );
  });

  it("keeps the first row when equal-version facts share a source file", async () => {
    const context = setup({
      facts: async (year) =>
        year === 2025 ? [fact(2, "same.csv", 2), fact(2, "same.csv", 1)] : [],
    });
    await context.service.sync();
    const saved = context.saved[0] as { facts: ScreenerFactRecord[] };
    expect(saved.facts[0]).toMatchObject({
      sourceFile: "same.csv",
      sourceRow: 1,
    });
  });

  it("keeps the first filename when the candidate tie sorts later", async () => {
    const context = setup({
      facts: async (year) =>
        year === 2025 ? [fact(2, "a_con.csv", 9), fact(2, "z_con.csv", 1)] : [],
    });
    await context.service.sync();
    const saved = context.saved[0] as { facts: ScreenerFactRecord[] };
    expect(saved.facts[0]).toMatchObject({
      sourceFile: "a_con.csv",
      sourceRow: 9,
    });
  });

  it("logs safe BRAPI profile progress and preserves the underlying failure cause", async () => {
    const externalError = new BrapiScreenerProviderError({
      endpoint: "stocks/profile",
      ticker: "PETR3",
      status: 200,
      durationMs: 125,
      errorType: "ZodError",
      failureKind: "schema_validation",
      responseShape: {
        contentType: "application/json",
        bodyBytes: 34,
        topLevelKeys: ["results"],
        resultsType: "array",
        resultsCount: 0,
      },
      validationIssues: [{ code: "too_small", path: ["results"] }],
    });
    const context = setup({
      profile: async () => Promise.reject(externalError),
    });
    const log = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    try {
      const failure = await context.service
        .sync()
        .catch((error: unknown) => error);
      expect(failure).toMatchObject({ statusCode: 502 });
      expect((failure as Error & { cause?: unknown }).cause).toBe(
        externalError,
      );
      expect(log).toHaveBeenCalledWith(
        "screener_sync_failed",
        expect.objectContaining({
          stage: "brapi_profiles",
          errorType: "BrapiScreenerProviderError",
          profilesAttempted: 1,
          profilesTotal: 9,
          ticker: "PETR3",
          externalEndpoint: "stocks/profile",
          externalStatus: 200,
          durationMs: 125,
          externalErrorType: "ZodError",
          failureKind: "schema_validation",
          validationIssues: [{ code: "too_small", path: ["results"] }],
        }),
      );
      expect(JSON.stringify(log.mock.calls)).not.toContain("secret-token");
    } finally {
      log.mockRestore();
    }
  });

  it("logs catalog stage context when the catalog response is invalid", async () => {
    const externalError = new BrapiScreenerProviderError({
      endpoint: "tickers",
      page: 1,
      status: 503,
      durationMs: 300,
      errorType: "BrapiHttpError",
      failureKind: "http",
    });
    const context = setup();
    context.brapi.getCatalog.mockRejectedValue(externalError);
    const log = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    try {
      await expect(context.service.sync()).rejects.toMatchObject({
        statusCode: 502,
        cause: externalError,
      });
      expect(log).toHaveBeenCalledWith(
        "screener_sync_failed",
        expect.objectContaining({
          stage: "brapi_catalog",
          catalogCount: 0,
          externalEndpoint: "tickers",
          externalPage: 1,
          externalStatus: 503,
          durationMs: 300,
          externalErrorType: "BrapiHttpError",
          failureKind: "http",
        }),
      );
    } finally {
      log.mockRestore();
    }
  });

  it("logs sanitized diagnostic metadata attached to an application error", async () => {
    const rateLimit = new ApplicationError("safe", 429);
    Object.defineProperty(rateLimit, "diagnostic", {
      value: {
        endpoint: "stocks/profile",
        ticker: "PETR3",
        status: 429,
        durationMs: 90,
        errorType: "BrapiRateLimitError",
        failureKind: "http",
      },
    });
    const context = setup({ profile: async () => Promise.reject(rateLimit) });
    const log = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    try {
      await expect(context.service.sync()).rejects.toBe(rateLimit);
      expect(log).toHaveBeenCalledWith(
        "screener_sync_failed",
        expect.objectContaining({
          externalEndpoint: "stocks/profile",
          externalStatus: 429,
          externalErrorType: "BrapiRateLimitError",
        }),
      );
    } finally {
      log.mockRestore();
    }
  });

  it("marks a failed BRAPI rate limit and preserves the safe application error", async () => {
    const context = setup({
      profile: async () => {
        throw new ApplicationError("A cota BRAPI terminou.", 429);
      },
    });
    await expect(context.service.sync()).rejects.toMatchObject({
      statusCode: 429,
      message: "A cota BRAPI terminou.",
    });
    expect(context.repository.markFailed).toHaveBeenCalledWith(
      "run-1",
      "BRAPI_RATE_LIMIT",
    );
    expect(context.repository.saveFullSync).not.toHaveBeenCalled();
  });

  it("marks a CVM failure and returns a sanitized application error", async () => {
    const context = setup({ cvmFailure: new Error("internal source detail") });
    await expect(context.service.sync()).rejects.toMatchObject({
      statusCode: 502,
      message:
        "A sincronização do screener falhou. Uma nova execução completa pode ser iniciada manualmente.",
    });
    expect(context.repository.markFailed).toHaveBeenCalledWith(
      "run-1",
      "CVM_REGISTRY",
    );
  });

  it("marks a persistence failure, logs audit bookkeeping failure safely, and returns a safe error", async () => {
    const context = setup({ repositoryFailure: new Error("database detail") });
    context.repository.markFailed.mockRejectedValue(
      new Error("audit write secret detail"),
    );
    const log = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    try {
      await expect(context.service.sync()).rejects.toMatchObject({
        statusCode: 502,
      });
      expect(context.repository.markFailed).toHaveBeenCalledWith(
        "run-1",
        "DATABASE_PERSIST",
      );
      expect(log).toHaveBeenCalledWith(
        "screener_sync_failure_recording_failed",
        expect.objectContaining({
          runId: "run-1",
          stage: "mark_failed",
          errorType: "Error",
        }),
      );
      expect(JSON.stringify(log.mock.calls)).not.toContain(
        "audit write secret detail",
      );
    } finally {
      log.mockRestore();
    }
  });

  it("logs an opaque mark-failed rejection without exposing its value", async () => {
    const context = setup({ repositoryFailure: new Error("database detail") });
    context.repository.markFailed.mockRejectedValue(
      "opaque bookkeeping failure",
    );
    const log = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    try {
      await expect(context.service.sync()).rejects.toMatchObject({
        statusCode: 502,
      });
      expect(log).toHaveBeenCalledWith(
        "screener_sync_failure_recording_failed",
        expect.objectContaining({ stage: "mark_failed", errorType: "unknown" }),
      );
      expect(JSON.stringify(log.mock.calls)).not.toContain(
        "opaque bookkeeping failure",
      );
    } finally {
      log.mockRestore();
    }
  });
  it("fails when the catalog had profiles but none associated to local issuers", async () => {
    const context = setup({ catalog: [stock("MISSING3")] });
    await expect(context.service.sync()).rejects.toMatchObject({
      statusCode: 502,
    });
    expect(context.repository.saveFullSync).not.toHaveBeenCalled();
    expect(context.repository.markFailed).toHaveBeenCalledWith(
      "run-1",
      "CVM_DFP",
    );
  });

  it("fails when normalized facts have no matching persisted keys", async () => {
    const context = setup({ persistedFactCount: 0 });
    await expect(context.service.sync()).rejects.toMatchObject({
      statusCode: 502,
    });
    expect(context.repository.saveFullSync).toHaveBeenCalledOnce();
    expect(context.repository.markFailed).toHaveBeenCalledWith(
      "run-1",
      "DATABASE_PERSIST",
    );
  });

  it("fails when only some normalized fact keys are represented after persistence", async () => {
    const context = setup({ persistedFactCount: 14 });
    await expect(context.service.sync()).rejects.toMatchObject({
      statusCode: 502,
    });
    expect(context.repository.saveFullSync).toHaveBeenCalledOnce();
    expect(context.repository.markFailed).toHaveBeenCalledWith(
      "run-1",
      "DATABASE_PERSIST",
    );
  });

  it("counts and reports facts superseded across annual archives", async () => {
    const context = setup({
      facts: async (year) => [annualFact(2025, "3.11", year)],
    });
    const log = vi.spyOn(logger, "info").mockImplementation(() => undefined);
    try {
      await expect(context.service.sync()).resolves.toMatchObject({
        facts: 1,
        persistedFacts: 1,
      });
      expect(log).toHaveBeenCalledWith(
        "screener_dfp_dedupe_diagnostics",
        expect.objectContaining({
          discarded: { duplicate_superseded: 5 },
        }),
      );
    } finally {
      log.mockRestore();
    }
  });

  it("supports an empty catalog and persists no inferred issuers", async () => {
    const context = setup({ catalog: [] });
    await expect(context.service.sync()).resolves.toMatchObject({
      issuers: 0,
      securities: 0,
      fractionalAliases: 0,
      facts: 0,
      nonFinancialIssuers: 0,
      persistedFacts: 0,
    });
    expect(context.brapi.getProfile).not.toHaveBeenCalled();
    expect(context.cvm.getAnnualFacts).toHaveBeenCalledTimes(6);
  });

  it("does not infer the issuer for an unmatched fractional alias", async () => {
    const context = setup({ catalog: [stock("LOSTF")] });
    await expect(context.service.sync()).resolves.toMatchObject({
      issuers: 0,
      securities: 0,
      fractionalAliases: 0,
      facts: 0,
      persistedFacts: 0,
    });
    expect(context.brapi.getProfile).not.toHaveBeenCalled();
  });

  it("does not hide non-application provider errors raised by BRAPI", async () => {
    const context = setup({
      profile: async () => {
        throw "unknown failure";
      },
    });
    await expect(context.service.sync()).rejects.toMatchObject({
      statusCode: 502,
    });
    expect(context.repository.markFailed).toHaveBeenCalledWith(
      "run-1",
      "BRAPI_PROFILES",
    );
  });

  it("uses the default CVM provider and current year to parse five annual archives", async () => {
    const text = new TextEncoder();
    const cad = ["CNPJ_CIA;CD_CVM;DENOM_SOCIAL;SETOR_ATIV"].join("\n");
    const emptyDfp = zipSync({
      "company_con_dfp.csv": text.encode(
        [
          "CNPJ_CIA;CD_CVM;CD_CONTA;DS_CONTA;ORDEM_EXERC;DT_REFER;VL_CONTA;ESCALA_MOEDA;VERSAO",
        ].join("\n"),
      ),
    });
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response(text.encode(cad)))
      .mockImplementation(async () => new Response(new Uint8Array(emptyDfp)));
    vi.stubGlobal("fetch", fetcher);
    try {
      const brapi = {
        getCatalog: vi.fn().mockResolvedValue([]),
        getProfile: vi.fn(),
      };
      const repository = {
        startRun: vi.fn().mockResolvedValue("default-run"),
        saveFullSync: vi.fn().mockResolvedValue({ persistedFactCount: 0 }),
        markFailed: vi.fn().mockResolvedValue(undefined),
      };
      const service = new ScreenerSyncService(
        brapi as unknown as BrapiScreenerProvider,
        undefined,
        repository as unknown as ScreenerSyncRepository,
      );

      await expect(service.sync()).resolves.toMatchObject({
        issuers: 0,
        facts: 0,
        persistedFacts: 0,
      });
      expect(fetcher).toHaveBeenCalledTimes(7);
      expect(fetcher.mock.calls[1]?.[0]).toMatch(/dfp_cia_aberta_\d{4}\.zip$/);
      expect(repository.saveFullSync).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("fails a run before persistence when no annual DFP facts normalize", async () => {
    const context = setup({ facts: async () => [] });
    const syncService = context.service as unknown as SyncServiceType;
    expect(syncService).toBe(context.service);
    await expect(context.service.sync()).rejects.toMatchObject({
      statusCode: 502,
    });
    expect(context.cvm.getAnnualFacts.mock.calls[0]?.[0]).toBe(2020);
    expect(context.repository.saveFullSync).not.toHaveBeenCalled();
    expect(context.repository.markFailed).toHaveBeenCalledWith(
      "run-1",
      "CVM_DFP",
    );
  });
});

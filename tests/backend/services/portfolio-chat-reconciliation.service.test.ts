import { beforeEach, describe, expect, it, vi } from "vitest";

const source = vi.hoisted(() => ({
  reconciliationSummary: vi.fn(),
}));
vi.mock("@/backend/services/import.service", () => ({
  importService: source,
}));

import { buildB3ReconciliationSummary } from "@/backend/services/b3-reconciliation-summary";
import { PortfolioChatReconciliationService } from "@/backend/services/portfolio-chat-reconciliation.service";
import {
  getDataOwnerId,
  runWithDataOwner,
} from "@/infrastructure/auth/data-owner-context";

const service = new PortfolioChatReconciliationService();
const trade = (
  id: string,
  ticker: string,
  product: string,
  originalAssetCode: string | null = null,
) => ({
  id,
  importId: "trade-import",
  sourceRow: 2,
  identityFingerprint: id,
  side: "BUY" as const,
  tradingDate: "2026-12-01",
  market: "VISTA",
  product,
  assetCode: ticker,
  originalAssetCode,
  institution: "Corretora",
  quantity: "2",
  unitPrice: "25.99",
  grossValue: "51.98",
});
const movement = (id: string, ticker: string, date = "2026-12-03") => ({
  id,
  direction: "CREDITO",
  occurredAt: date,
  movementType: "Liquidação",
  product: ticker,
  assetCode: ticker,
  originalAssetCode: null,
  institution: "Corretora",
  quantity: "2.000",
  unitPrice: "25.99",
  operationValue: "51.98",
});

const summary = () =>
  buildB3ReconciliationSummary(
    [
      trade("linked", "PETR4", "Petrobrás", "PETR4F"),
      trade("candidate", "VALE3", "Vale"),
      trade("multiple", "ITUB4", "Itaú Unibanco"),
      trade("missing", "WEGE3", "WEG"),
      trade("different-date", "BBAS3", "Banco do Brasil"),
      trade("separate", "ABEV3", "Ambev"),
    ],
    [
      movement("petr", "PETR4"),
      movement("vale", "VALE3"),
      movement("itub-one", "ITUB4"),
      movement("itub-two", "ITUB4"),
      movement("wrong-day", "BBAS3", "2026-12-04"),
      movement("abev", "ABEV3"),
    ],
    [
      {
        tradingItemId: "linked",
        movementItemId: "petr",
        status: "LINK",
        eventOrder: 9,
      },
      {
        tradingItemId: "separate",
        movementItemId: "abev",
        status: "LINK",
        eventOrder: 2,
      },
      {
        tradingItemId: "separate",
        movementItemId: "abev",
        status: "KEEP_SEPARATE",
        eventOrder: 10,
      },
    ],
  );

describe("PortfolioChatReconciliationService", () => {
  beforeEach(() => vi.clearAllMocks());

  it("requires the authenticated owner before touching the imported read model", async () => {
    await expect(
      service.answer({ mode: "summary" }, "req"),
    ).rejects.toMatchObject({ statusCode: 401 });
    expect(source.reconciliationSummary).not.toHaveBeenCalled();
  });

  it("distinguishes confirmed, suggested, ambiguous, missing and separated states", async () => {
    source.reconciliationSummary.mockImplementation(async () => {
      expect(getDataOwnerId()).toBe("owner-session");
      return summary();
    });
    const { message } = await runWithDataOwner("owner-session", () =>
      service.answer({ mode: "summary" }, "req-b3"),
    );
    expect(source.reconciliationSummary).toHaveBeenCalledWith("req-b3");
    expect(message).toContain("Vínculos confirmados: 1");
    expect(message).toContain("Sugestões aguardando revisão: 1");
    expect(message).toContain("com mais de uma correspondência ou conflito: 1");
    expect(message).toContain("sem liquidação compatível encontrada: 2");
    expect(message).toContain("Pares mantidos separados por decisão: 1");
    expect(message).toContain(
      "PETR4 · compra de 01/12/2026: vínculo confirmado",
    );
    expect(message).toContain(
      "BBAS3 · compra de 01/12/2026: A data não coincide com D+2",
    );
    expect(message).toContain(
      "ABEV3 · compra de 01/12/2026: par mantido separado",
    );
    expect(message).toContain("Não comprova o histórico completo da B3");
  });

  it("filters confirmed replies by ticker, original ticker or normalized name", async () => {
    source.reconciliationSummary.mockResolvedValue(summary());
    for (const assetQuery of ["petr4", "PETR4F", "petrobras"]) {
      const { message } = await runWithDataOwner("test-owner", () =>
        service.answer({ mode: "confirmed", assetQuery }, "req"),
      );
      expect(message).toContain("Vínculos confirmados: 1");
      expect(message).not.toContain("VALE3");
      expect(message).not.toContain("aguardando revisão");
    }
  });

  it("keeps confirmed entries out of pending lists and uses actual matched coverage", async () => {
    source.reconciliationSummary.mockResolvedValue(summary());
    const { message } = await runWithDataOwner("test-owner", () =>
      service.answer({ mode: "pending", assetQuery: "ITAU" }, "req"),
    );
    expect(message).toContain("com mais de uma correspondência ou conflito: 1");
    expect(message).toContain("ITUB4");
    expect(message).not.toContain("PETR4");
    expect(message).not.toContain("Vínculos confirmados");
    expect(message).toContain("sem calendário oficial de feriados");
  });

  it("does not imply a verified zero when there are no matching imports", async () => {
    source.reconciliationSummary
      .mockResolvedValueOnce(buildB3ReconciliationSummary([], []))
      .mockResolvedValueOnce(summary());
    const [empty, notFound] = await runWithDataOwner("test-owner", () =>
      Promise.all([
        service.answer({ mode: "summary" }, "empty"),
        service.answer({ mode: "pending", assetQuery: "FICT99" }, "absent"),
      ]),
    );
    expect(empty.message).toContain("não encontrei negociações importadas");
    expect(notFound.message).toContain("Não encontrei negociações ou pares");
    expect(empty.message).not.toContain("confirmados: 0");
    expect(notFound.message).not.toContain("compatível encontrada: 0");
  });

  it("bounds printed details without truncating actual classification counts", async () => {
    source.reconciliationSummary.mockResolvedValue(
      buildB3ReconciliationSummary(
        Array.from({ length: 12 }, (_, index) =>
          trade(`t-${index}`, `TEST${index}`, `Teste ${index}`),
        ),
        [],
      ),
    );
    const { message } = await runWithDataOwner("test-owner", () =>
      service.answer({ mode: "pending" }, "req"),
    );
    expect(message).toContain("sem liquidação compatível encontrada: 12");
    expect(message).toContain("Mostrando 8 de 12 registros desse recorte");
    expect(message.match(/compra de/g)).toHaveLength(8);
  });
});

describe("partial B3 import coverage", () => {
  it("rejects a filter without a usable ticker or name", async () => {
    source.reconciliationSummary.mockResolvedValue(summary());
    const { message } = await runWithDataOwner("test-owner", () =>
      service.answer({ mode: "pending", assetQuery: "??? " }, "req"),
    );
    expect(message).toContain("Informe o código ou o nome do ativo");
  });

  it("distinguishes no confirmations from no imported records", async () => {
    source.reconciliationSummary.mockResolvedValue(summary());
    const { message } = await runWithDataOwner("test-owner", () =>
      service.answer({ mode: "confirmed", assetQuery: "WEGE3" }, "req"),
    );
    expect(message).toContain("Vínculos confirmados: 0");
    expect(message).not.toContain("Não encontrei negociações");
  });

  it("describes sales with a missing ticker or file date without fabricating them", async () => {
    source.reconciliationSummary.mockResolvedValue(
      buildB3ReconciliationSummary(
        [
          {
            ...trade("legacy", "OLD4", "Nome da primeira importação"),
            assetCode: null,
            originalAssetCode: "OLD4",
            tradingDate: "",
            side: "SELL",
          },
          {
            ...trade("named", "NEW3", "Fundo sem código informado"),
            assetCode: null,
            side: "SELL",
          },
        ],
        [],
      ),
    );
    const { message } = await runWithDataOwner("test-owner", () =>
      service.answer({ mode: "pending" }, "req"),
    );
    expect(message).toContain("OLD4 · venda de data não informada");
    expect(message).toContain("Fundo sem código informado · venda");
  });
});

describe("B3 buy and sell filters", () => {
  it("classifies only the requested trade side in all states", async () => {
    const buy = summary();
    const sellTrades = [
      "linked",
      "candidate",
      "multiple",
      "unmatched",
      "separate",
    ].map((id, index) => ({
      ...trade(id, `SELL${index}`, `Ativo ${index}`),
      side: "SELL" as const,
    }));
    const sellMovements = [0, 1, 2, 2, 4].map((index, row) => ({
      ...movement(`m-${row}`, `SELL${index}`),
      direction: "DEBITO",
    }));
    const sell = buildB3ReconciliationSummary(sellTrades, sellMovements, [
      {
        tradingItemId: "linked",
        movementItemId: "m-0",
        status: "LINK",
        eventOrder: 1,
      },
      {
        tradingItemId: "separate",
        movementItemId: "m-4",
        status: "KEEP_SEPARATE",
        eventOrder: 2,
      },
    ]);
    // Trade identifiers are unique across both imported sides.
    const tradeId = (id: string) => `sell-${id}`;
    source.reconciliationSummary.mockResolvedValue({
      ...buy,
      confirmed: [
        ...buy.confirmed,
        ...sell.confirmed.map((row) => ({
          ...row,
          tradeId: tradeId(row.tradeId),
        })),
      ],
      candidates: [
        ...buy.candidates,
        ...sell.candidates.map((row) => ({
          ...row,
          tradeId: tradeId(row.tradeId),
        })),
      ],
      ambiguous: [
        ...buy.ambiguous,
        ...sell.ambiguous.map((row) => ({
          ...row,
          tradeId: tradeId(row.tradeId),
          pairs: row.pairs.map((pair) => ({
            ...pair,
            tradeId: tradeId(pair.tradeId),
          })),
        })),
      ],
      separated: [
        ...buy.separated,
        ...sell.separated.map((row) => ({
          ...row,
          tradeId: tradeId(row.tradeId),
        })),
      ],
      unmatched: [
        ...buy.unmatched,
        ...sell.unmatched.map((row) => ({
          ...row,
          tradeId: tradeId(row.tradeId),
        })),
      ],
    });
    const results = await runWithDataOwner("test-owner", () =>
      Promise.all([
        service.answer({ mode: "summary", side: "SELL" }, "sell"),
        service.answer({ mode: "summary", side: "BUY" }, "buy"),
        service.answer(
          { mode: "confirmed", side: "SELL", assetQuery: "PETR4" },
          "filtered-out",
        ),
      ]),
    );
    expect(results[0].message).toContain("Recorte: vendas.");
    expect(results[0].message).toContain("Vínculos confirmados: 1");
    expect(results[0].message).toContain("Sugestões aguardando revisão: 1");
    expect(results[0].message).toContain(
      "com mais de uma correspondência ou conflito: 1",
    );
    expect(results[0].message).toContain(
      "sem liquidação compatível encontrada: 1",
    );
    expect(results[0].message).toContain(
      "Pares mantidos separados por decisão: 1",
    );
    expect(results[0].message).toContain("SELL0 · venda");
    expect(results[0].message).not.toContain("compra de");
    expect(results[1].message).toContain("Recorte: compras.");
    expect(results[1].message).toContain(
      "sem liquidação compatível encontrada: 2",
    );
    expect(results[1].message).not.toContain("venda de");
    expect(results[2].message).toContain("Não encontrei negociações");
    expect(results[2].message).toContain("Recorte: vendas.");
  });
});

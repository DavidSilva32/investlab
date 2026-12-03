import { beforeEach, describe, expect, it, vi } from "vitest";

const chat = vi.hoisted(() => ({ query: vi.fn() }));
const read = vi.hoisted(() => ({
  getYield: vi.fn(),
  getMyFinancialSummary: vi.fn(),
  getMyObjectives: vi.fn(),
}));
const logger = vi.hoisted(() => ({ info: vi.fn() }));
vi.mock("@/backend/services/portfolio-chat-query.service", () => ({
  portfolioChatQueryService: chat,
}));
vi.mock("@/infrastructure/logging/logger", () => ({ logger }));
vi.mock("@/backend/services/emergency-reserve-yield.service", () => ({
  emergencyReserveYieldService: read,
}));
vi.mock("@/backend/services/mcp-portfolio-tools.service", () => ({
  mcpPortfolioToolsService: read,
}));

import { PortfolioChatQueryController } from "@/backend/controllers/portfolio-chat-query.controller";
import { runWithDataOwner } from "@/infrastructure/auth/data-owner-context";

const makeRequest = (body: string) =>
  new Request("http://test/api/portfolio/chat/query", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });

describe("PortfolioChatQueryController", () => {
  beforeEach(() => vi.clearAllMocks());

  it("validates and delegates a portfolio query", async () => {
    chat.query.mockResolvedValue({ message: "Encontrado", items: [] });
    const response = await new PortfolioChatQueryController().post(
      makeRequest(
        JSON.stringify({ intent: "asset-list", assetClassId: "fiis" }),
      ),
      "req-1",
    );
    expect(await response.json()).toEqual({ message: "Encontrado", items: [] });
    expect(chat.query).toHaveBeenCalledWith(
      { intent: "asset-list", assetClassId: "fiis" },
      "req-1",
    );
    expect(logger.info).toHaveBeenCalledWith(
      "portfolio_chat_query_completed",
      expect.objectContaining({
        requestId: "req-1",
        intent: "asset-list",
        resultCount: 0,
      }),
    );
  });

  it("logs zero results when a service result contains a null item list", async () => {
    chat.query.mockResolvedValue({ message: "Sem resultados", items: null });
    const response = await new PortfolioChatQueryController().post(
      makeRequest(
        JSON.stringify({ intent: "asset-list", assetClassId: "fiis" }),
      ),
      "req-2",
    );
    expect(response.status).toBe(200);
    expect(logger.info).toHaveBeenCalledWith(
      "portfolio_chat_query_completed",
      expect.objectContaining({ requestId: "req-2", resultCount: 0 }),
    );
  });

  it("logs the number of listed positions", async () => {
    chat.query.mockResolvedValue({
      message: "Ativos encontrados",
      items: [{ id: "itub4" }],
    });
    await new PortfolioChatQueryController().post(
      makeRequest(
        JSON.stringify({ intent: "asset-list", assetClassId: "fiis" }),
      ),
      "req-3",
    );
    expect(logger.info).toHaveBeenCalledWith(
      "portfolio_chat_query_completed",
      expect.objectContaining({ requestId: "req-3", resultCount: 1 }),
    );
  });

  it("logs zero results for a value response without a candidate list", async () => {
    chat.query.mockResolvedValue({ message: "Valor acompanhado" });
    await new PortfolioChatQueryController().post(
      makeRequest(
        JSON.stringify({
          intent: "asset-class-value",
          assetClassId: "fiis",
        }),
      ),
      "req-4",
    );
    expect(logger.info).toHaveBeenCalledWith(
      "portfolio_chat_query_completed",
      expect.objectContaining({ requestId: "req-4", resultCount: 0 }),
    );
  });

  it("rejects malformed JSON and incomplete query contracts", async () => {
    const controller = new PortfolioChatQueryController();
    await expect(
      controller.post(makeRequest("{"), "req-1"),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      controller.post(
        makeRequest(JSON.stringify({ intent: "asset-value" })),
        "req-1",
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      controller.post(
        makeRequest(JSON.stringify({ intent: "asset-list" })),
        "req-1",
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(chat.query).not.toHaveBeenCalled();
  });
});

describe("authenticated chat read queries", () => {
  beforeEach(() => vi.clearAllMocks());

  const ask = (payload: Record<string, unknown>) =>
    new PortfolioChatQueryController().post(
      makeRequest(JSON.stringify(payload)),
      "req-read",
    );
  const askAsOwner = (payload: Record<string, unknown>) =>
    runWithDataOwner("signed-in-owner", () => ask(payload));

  it.each([
    { intent: "reserve-yield" },
    { intent: "finance-compare" },
    { intent: "objective-review", review: "missing" },
  ])("requires the authenticated data owner for $intent", async (payload) => {
    await expect(ask({ ...payload, userId: "injected" })).rejects.toMatchObject(
      { statusCode: 401 },
    );
    expect(read.getYield).not.toHaveBeenCalled();
    expect(read.getMyFinancialSummary).not.toHaveBeenCalled();
    expect(read.getMyObjectives).not.toHaveBeenCalled();
  });

  it("asks for the user's contracted percentage instead of assuming 100% CDI", async () => {
    read.getYield.mockResolvedValue({ status: "missing_cdi_percentage" });
    const response = await askAsOwner({ intent: "reserve-yield" });
    expect(await response.json()).toMatchObject({
      message: expect.stringContaining("A quanto do CDI"),
      clarification: "cdi_percentage",
    });
    expect(read.getYield).toHaveBeenCalledWith(
      { cdiPercentage: undefined, month: undefined },
      "req-read",
    );
  });

  it("reports reserve observations and forecast as distinct gross scenarios", async () => {
    read.getYield.mockResolvedValue({
      status: "available",
      balanceCents: "1000000",
      balanceDate: "2026-12-02",
      cdiPercentage: 110,
      cdiSource: { latestDate: "2026-12-02" },
      dailyGrossCents: "550",
      monthObservedRateScenarioGrossCents: "1045",
      monthProjectionGrossCents: "12114",
      month: "2026-12",
      officialMonthCount: 2,
      todayRateStatus: "unpublished",
      todayGrossCents: null,
      missingOfficialDates: [],
    });
    const response = await askAsOwner({
      intent: "reserve-yield",
      cdiPercentage: 110,
      month: "2026-12",
    });
    const { message, clarification } = await response.json();
    expect(clarification).toBeUndefined();
    expect(message).toContain("5,50");
    expect(message).toContain("10,45");
    expect(message).toContain("121,14");
    expect(message).toContain("não foi publicado");
    expect(message).toContain("Não representam o valor efetivamente creditado");
  });

  it("does not fill unknown reserve returns with zero", async () => {
    read.getYield.mockResolvedValue({ status: "missing_cdi_rates" });
    const response = await askAsOwner({
      intent: "reserve-yield",
      cdiPercentage: 100,
    });
    expect((await response.json()).message).toContain(
      "Não encontrei dados suficientes do CDI oficial",
    );
  });

  it("compares the selected month to the previous month across a year boundary", async () => {
    read.getMyFinancialSummary.mockResolvedValue({
      month: "2026-01",
      summary: { income: "100.00", expenses: "30.00", periodResult: "70.00" },
      comparison: {
        baselineMonth: "2025-12",
        baseline: { income: null, expenses: "25.00", periodResult: null },
        delta: { income: null, expenses: "5.00", periodResult: null },
      },
    });
    const response = await askAsOwner({
      intent: "finance-compare",
      month: "2026-01",
      userId: "injected",
    });
    const { message } = await response.json();
    expect(read.getMyFinancialSummary).toHaveBeenCalledWith(
      "signed-in-owner",
      "2026-01",
      "2025-12",
    );
    expect(message).toContain("janeiro de 2026 × dezembro de 2025");
    expect(message).toContain("sem dados");
    expect(message).toContain("5,00");
    expect(message).toContain("não é saldo bancário");
  });

  it.each([
    ["missing", { tracking: "missing" }, "sem saldo observado"],
    [
      "oldest",
      { tracking: "observed", sortBy: "oldest_observation" },
      "15/11/2026",
    ],
    ["progress", { sortBy: "progress_desc" }, "50% da meta"],
  ])(
    "asks for the correct objective view: %s",
    async (review, filter, phrase) => {
      read.getMyObjectives.mockResolvedValue({
        objectives: [
          {
            name: "Viagem",
            balanceTracking: { observedOn: "2026-11-15" },
            progressPercent: 50,
          },
        ],
      });
      const response = await askAsOwner({ intent: "objective-review", review });
      expect((await response.json()).message).toContain(phrase);
      expect(read.getMyObjectives).toHaveBeenCalledWith(
        "signed-in-owner",
        "req-read",
        filter,
      );
    },
  );

  it("rejects invalid reserve, comparison and objectives inputs", async () => {
    for (const payload of [
      { intent: "reserve-yield", cdiPercentage: "100" },
      { intent: "reserve-yield", cdiPercentage: 0 },
      { intent: "reserve-yield", month: "2026-13" },
      { intent: "finance-compare", compareMonth: "invalid" },
      { intent: "objective-review", review: "arbitrary" },
    ]) {
      await expect(askAsOwner(payload)).rejects.toMatchObject({
        statusCode: 400,
      });
    }
    expect(read.getYield).not.toHaveBeenCalled();
    expect(read.getMyFinancialSummary).not.toHaveBeenCalled();
    expect(read.getMyObjectives).not.toHaveBeenCalled();
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

const chat = vi.hoisted(() => ({ query: vi.fn() }));
const read = vi.hoisted(() => ({
  getYield: vi.fn(),
  getSummary: vi.fn(),
  getMyFinancialSummary: vi.fn(),
  simulateMonthlyCapacity: vi.fn(),
  getMyObjectives: vi.fn(),
  concentrationAnswer: vi.fn(),
  reconciliationAnswer: vi.fn(),
}));
const logger = vi.hoisted(() => ({ info: vi.fn() }));
vi.mock("@/backend/services/portfolio-chat-query.service", () => ({
  portfolioChatQueryService: chat,
}));
vi.mock("@/infrastructure/logging/logger", () => ({ logger }));
vi.mock("@/backend/services/emergency-reserve.service", () => ({
  emergencyReserveService: read,
}));
vi.mock("@/backend/services/emergency-reserve-yield.service", () => ({
  emergencyReserveYieldService: read,
}));
vi.mock("@/backend/services/financial.service", () => ({
  financialService: { simulateMonthlyCapacity: read.simulateMonthlyCapacity },
}));
vi.mock("@/backend/services/mcp-portfolio-tools.service", () => ({
  mcpPortfolioToolsService: read,
}));

vi.mock("@/backend/services/portfolio-chat-concentration.service", () => ({
  portfolioChatConcentrationService: { answer: read.concentrationAnswer },
}));
vi.mock("@/backend/services/portfolio-chat-reconciliation.service", () => ({
  portfolioChatReconciliationService: { answer: read.reconciliationAnswer },
}));

import { PortfolioChatQueryController } from "@/backend/controllers/portfolio-chat-query.controller";
import {
  getDataOwnerId,
  runWithDataOwner,
} from "@/infrastructure/auth/data-owner-context";

const makeRequest = (body: string) =>
  new Request("http://test/api/portfolio/chat/query", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });

describe("PortfolioChatQueryController", () => {
  beforeEach(() => vi.clearAllMocks());

  describe("reserve and finance insights", () => {
    const controller = new PortfolioChatQueryController();
    const post = (body: object) =>
      controller.post(makeRequest(JSON.stringify(body)), "req-insight");
    const ask = (body: object, owner = "account-a") =>
      runWithDataOwner(owner, async () => (await post(body)).json());

    it.each(["reserve-status", "finance-summary"])(
      "authenticates %s and rejects a caller-supplied account",
      async (intent) => {
        await expect(post({ intent })).rejects.toMatchObject({
          statusCode: 401,
        });
        await expect(
          ask({ intent, ownerId: "account-b" }),
        ).rejects.toMatchObject({ statusCode: 400 });
        expect(read.getSummary).not.toHaveBeenCalled();
        expect(read.getMyFinancialSummary).not.toHaveBeenCalled();
      },
    );

    const observed = {
      hasObservedBalance: true,
      balanceCents: "350000",
      balanceDate: "2026-12-14",
      coveredMonths: 3.5,
      monthlyExpensesCents: "100000",
      targetValueCents: "600000",
      differenceCents: "250000",
      progressPercentage: 58.333,
    };

    it("uses only the data owner in the request and shows the reserve date, denominator, progress and gap", async () => {
      read.getSummary.mockImplementation(async () =>
        getDataOwnerId() === "account-a"
          ? observed
          : { hasObservedBalance: false, balanceCents: null },
      );
      const a = await ask({ intent: "reserve-status" });
      const b = await ask({ intent: "reserve-status" }, "account-b");
      expect(a.message).toMatch(
        /14\/12\/2026.*3,5 meses.*1.000,00.*58,3%.*2.500,00/,
      );
      expect(b.message).toContain("não há saldo");
      expect(b.message).not.toContain("3.500");
    });

    it.each([
      [{ hasObservedBalance: true, balanceCents: null }, "não há saldo"],
      [{ balanceDate: null, coveredMonths: null }, "não há uma base mensal"],
      [{ monthlyExpensesCents: null }, "não há uma base mensal"],
      [{ targetValueCents: null }, "meta ainda não"],
      [{ differenceCents: null }, "meta ainda não"],
      [{ progressPercentage: null }, "meta ainda não"],
      [{ differenceCents: "0", progressPercentage: 100 }, "atingiu a meta"],
      [
        { differenceCents: "-50000", progressPercentage: 108.3 },
        "acima da meta",
      ],
      [
        {
          balanceCents: "0",
          coveredMonths: 0,
          differenceCents: "600000",
          progressPercentage: 0,
        },
        "0 meses",
      ],
    ] as const)(
      "reports the reserve case %j without imputing unknown values",
      async (values, text) => {
        read.getSummary.mockResolvedValue({ ...observed, ...values });
        expect((await ask({ intent: "reserve-status" })).message).toContain(
          text,
        );
      },
    );

    it("summarizes one month in the authenticated account and distinguishes missing from zero", async () => {
      read.getMyFinancialSummary.mockImplementation(async (owner: string) => ({
        summary:
          owner === "account-a"
            ? { income: "1200.00", expenses: "0.00", periodResult: "1200.00" }
            : { income: null, expenses: null, periodResult: null },
      }));
      const a = await ask({ intent: "finance-summary", month: "2026-11" });
      expect(a.message).toMatch(/novembro de 2026/);
      expect(a.message).toMatch(/Saídas realizadas: R.\s*0,00/);
      expect(a.message).toContain("não é saldo bancário");
      expect(read.getMyFinancialSummary).toHaveBeenCalledWith(
        "account-a",
        "2026-11",
      );
      const b = await ask({ intent: "finance-summary" }, "account-b");
      expect(b.message).toContain("Entradas realizadas: sem dados");
      expect(b.message).not.toContain("1.200");
      expect(read.getMyFinancialSummary).toHaveBeenLastCalledWith(
        "account-b",
        expect.stringMatching(/^20\d{2}-\d{2}$/),
      );
      await expect(
        ask({ intent: "finance-summary", month: "2026-13" }),
      ).rejects.toMatchObject({ statusCode: 400 });
    });
  });

  describe("finance-leftover", () => {
    const controller = new PortfolioChatQueryController();
    const post = (body: object) =>
      controller.post(
        makeRequest(JSON.stringify({ intent: "finance-leftover", ...body })),
        "req-leftover",
      );
    const ask = (body: object) =>
      runWithDataOwner("owner", async () => (await post(body)).json());

    it("requires own-account authentication and a valid view and scope", async () => {
      await expect(post({ leftoverView: "recorded" })).rejects.toMatchObject({
        statusCode: 401,
      });
      await expect(post({ leftoverView: "everything" })).rejects.toMatchObject({
        statusCode: 400,
      });
      await expect(
        post({ leftoverView: "recorded", accountScope: "" }),
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(read.getMyFinancialSummary).not.toHaveBeenCalled();
    });

    it.each([
      [
        "bank-balance",
        undefined,
        "Não consigo confirmar o saldo bancário em dezembro",
      ],
      [
        "bank-balance",
        "nubank",
        "saldo bancário da conta indicada em dezembro",
      ],
      [
        "recorded",
        "nubank",
        "não consigo separar o resultado registrado por conta",
      ],
      [
        "projected",
        "nubank",
        "não consigo separar a sobra projetada por conta",
      ],
    ])(
      "never substitutes an aggregate for %s, scoped to %s",
      async (leftoverView, accountScope, wording) => {
        const result = await ask({
          leftoverView,
          accountScope,
          month: "2026-12",
        });
        expect(result.leftoverContext).toEqual({
          view: leftoverView,
          accountScope,
          month: "2026-12",
        });
        expect(result.message.toLocaleLowerCase("pt-BR")).toContain(
          wording.toLocaleLowerCase("pt-BR"),
        );
        expect(read.getMyFinancialSummary).not.toHaveBeenCalled();
        expect(read.simulateMonthlyCapacity).not.toHaveBeenCalled();
      },
    );

    it.each([
      [null, "não equivale a zero"],
      ["0.00", "0,00"],
      ["-4.50", "4,50"],
    ])(
      "distinguishes an absent recorded result from numeric %s",
      async (periodResult, text) => {
        read.getMyFinancialSummary.mockResolvedValue({
          summary: { periodResult },
        });
        const result = await ask({
          leftoverView: "recorded",
          month: "2026-11",
          userId: "other",
        });
        expect(result.message.toLocaleLowerCase("pt-BR")).toContain(text);
        expect(read.getMyFinancialSummary).toHaveBeenCalledWith(
          "owner",
          "2026-11",
        );
        expect(read.simulateMonthlyCapacity).not.toHaveBeenCalled();
      },
    );

    it("uses the planning simulator, preserving missing values and keeping forecasts separate", async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-12-15T12:00:00Z"));
      try {
        read.simulateMonthlyCapacity
          .mockResolvedValueOnce({ baseBalanceCents: "2500" })
          .mockResolvedValueOnce({ baseBalanceCents: null });
        const current = await ask({ leftoverView: "projected" });
        expect(current.message).toMatch(/25,00.*estimativa/);
        expect(current.leftoverContext).toEqual({
          month: "2026-12",
          view: "projected",
        });
        const future = await ask({
          leftoverView: "projected",
          month: "2027-01",
        });
        expect(future.message).toContain("não equivale a zero");
        const historical = await ask({
          leftoverView: "projected",
          month: "2026-11",
        });
        expect(historical.message).toContain(
          "só está disponível a partir do mês atual",
        );
        expect(read.simulateMonthlyCapacity.mock.calls).toEqual([
          [{ month: "2026-12" }],
          [{ month: "2027-01" }],
        ]);
        expect(read.getMyFinancialSummary).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it("routes concentration and reconciliation only in the authorized read context", async () => {
    read.concentrationAnswer.mockResolvedValue({
      message: "Concentração por classe",
    });
    read.reconciliationAnswer.mockResolvedValue({
      message: "Pendências atuais",
    });
    const c = new PortfolioChatQueryController();
    const portfolio = {
      intent: "portfolio-concentration",
      dimension: "class",
      limit: 3,
    };
    const reconciliation = {
      intent: "reconciliation-status",
      mode: "pending",
      query: "PETR4",
      side: "BUY",
    };
    await expect(
      c.post(makeRequest(JSON.stringify(portfolio)), "no-auth"),
    ).rejects.toMatchObject({ statusCode: 401 });
    await expect(
      c.post(makeRequest(JSON.stringify(reconciliation)), "no-auth"),
    ).rejects.toMatchObject({ statusCode: 401 });
    expect(read.concentrationAnswer).not.toHaveBeenCalled();
    expect(read.reconciliationAnswer).not.toHaveBeenCalled();
    await runWithDataOwner("owner", async () => {
      const a = await c.post(
        makeRequest(JSON.stringify({ ...portfolio, userId: "not-owner" })),
        "req-c",
      );
      const b = await c.post(
        makeRequest(JSON.stringify({ ...reconciliation, userId: "not-owner" })),
        "req-r",
      );
      expect(await a.json()).toEqual({ message: "Concentração por classe" });
      expect(await b.json()).toEqual({ message: "Pendências atuais" });
    });
    expect(read.concentrationAnswer).toHaveBeenCalledWith(
      { dimension: "class", limit: 3 },
      "req-c",
    );
    expect(read.reconciliationAnswer).toHaveBeenCalledWith(
      { mode: "pending", assetQuery: "PETR4", side: "BUY" },
      "req-r",
    );
  });

  it.each([
    { intent: "portfolio-concentration", dimension: "all" },
    { intent: "portfolio-concentration", dimension: "asset", limit: 100 },
    { intent: "reconciliation-status", mode: "unlink" },
  ])("rejects invalid or mutating analysis requests: %j", async (input) => {
    await expect(
      new PortfolioChatQueryController().post(
        makeRequest(JSON.stringify(input)),
        "bad",
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(read.concentrationAnswer).not.toHaveBeenCalled();
    expect(read.reconciliationAnswer).not.toHaveBeenCalled();
  });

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

  it("passes the default 100% and preserves a fallback if the service rejects it", async () => {
    read.getYield.mockResolvedValue({ status: "missing_cdi_percentage" });
    const response = await askAsOwner({ intent: "reserve-yield" });
    expect(await response.json()).toMatchObject({
      message: expect.stringContaining("A quanto do CDI"),
      clarification: "cdi_percentage",
    });
    expect(read.getYield).toHaveBeenCalledWith(
      { cdiPercentage: 100, month: undefined },
      "req-read",
    );
  });

  it("labels the default as a scenario, not the contracted rate", async () => {
    read.getYield.mockResolvedValue({
      status: "available",
      month: "2026-12",
      cdiPercentage: 100,
      balanceCents: "1000000",
      balanceDate: null,
      cdiSource: { latestDate: null, latestDailyRatePercent: null },
      dailyGrossCents: null,
      monthObservedRateScenarioGrossCents: null,
      monthProjectionGrossCents: "11058",
      projectedMonthCount: 22,
      projectionUsesOnlyLatestRate: true,
      todayGrossCents: null,
      todayRateStatus: "unavailable",
    });
    const response = await askAsOwner({ intent: "reserve-yield" });
    expect(await response.json()).toMatchObject({
      message: expect.stringContaining("100% do CDI (cenário padrão)"),
      reserveYield: { cdiPercentage: 100, cdiPercentageDefaulted: true },
    });
  });

  it.each([null, "0.054321"])(
    "reports distinct gross scenarios (daily rate %s)",
    async (publishedRate) => {
      read.getYield.mockResolvedValue({
        status: "available",
        balanceCents: "1000000",
        balanceDate: "2026-12-02",
        cdiPercentage: 110,
        cdiSource: {
          latestDate: "2026-12-02",
          latestDailyRatePercent: publishedRate,
        },
        dailyGrossCents: "550",
        monthObservedRateScenarioGrossCents: "1045",
        monthProjectionGrossCents: "12114",
        projectionUsesOnlyLatestRate: publishedRate !== null,
        projectedMonthCount: 20,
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
      const { message, clarification, reserveYield } = await response.json();
      expect(reserveYield).toMatchObject({
        dailyGrossCents: "550",
        monthProjectionGrossCents: "12114",
        projectionUsesOnlyLatestRate: publishedRate !== null,
      });
      expect(clarification).toBeUndefined();
      expect(message).toContain("5,50");
      if (publishedRate) expect(message).toContain("0,054321% ao dia");
      expect(message).toContain("10,45");
      expect(message).toContain("121,14");
      expect(message).toContain("não foi publicado");
      expect(message).toContain(
        "Não representam o valor efetivamente creditado",
      );
    },
  );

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

describe("native chat distinguishes missing figures from zero", () => {
  beforeEach(() => vi.clearAllMocks());

  const ask = (payload: Record<string, unknown>) =>
    runWithDataOwner("signed-in-owner", async () => {
      const response = await new PortfolioChatQueryController().post(
        makeRequest(JSON.stringify(payload)),
        "req-edge",
      );
      return response.json();
    });

  it("explains when the reserve balance has not been recorded", async () => {
    read.getYield.mockResolvedValue({ status: "missing_balance" });
    await expect(ask({ intent: "reserve-yield" })).resolves.toEqual({
      message: expect.stringContaining("Ainda não tenho um saldo registrado"),
    });
  });

  const scenario = (overrides: Record<string, unknown>) => ({
    status: "partial",
    balanceCents: "1000000",
    balanceDate: null,
    cdiPercentage: 100,
    cdiSource: { latestDate: null },
    dailyGrossCents: null,
    monthObservedRateScenarioGrossCents: null,
    monthProjectionGrossCents: null,
    month: "2026-12",
    officialMonthCount: 0,
    todayRateStatus: "unavailable",
    todayGrossCents: null,
    ...overrides,
  });

  it.each([
    ["weekend", "Hoje é fim de semana"],
    ["estimated_market_holiday", "não conta hoje como dia útil"],
  ])(
    "explains the %s rather than implying a regular business day",
    async (todayRateStatus, phrase) => {
      read.getYield.mockResolvedValue(
        scenario({ todayRateStatus, todayGrossCents: "0" }),
      );
      const { message } = await ask({
        intent: "reserve-yield",
        cdiPercentage: 100,
      });
      expect(message).toContain(phrase);
      expect(message).toContain("Não há dados suficientes");
      expect(message).not.toContain("Por dia útil:");
    },
  );

  it("reports a published same-day rate apart from an unavailable month", async () => {
    read.getYield.mockResolvedValue(
      scenario({ todayRateStatus: "published", todayGrossCents: "450" }),
    );
    const { message } = await ask({
      intent: "reserve-yield",
      cdiPercentage: 100,
    });
    expect(message).toContain("Hoje, à taxa já publicada");
    expect(message).toContain("4,50");
    expect(message).toContain("Não há dados suficientes");
  });

  it("can show a complete historical scenario without today's rate or a forecast", async () => {
    read.getYield.mockResolvedValue(
      scenario({
        month: "2026-11",
        monthObservedRateScenarioGrossCents: "12133",
        officialMonthCount: 19,
      }),
    );
    const { message } = await ask({
      intent: "reserve-yield",
      month: "2026-11",
      cdiPercentage: 100,
    });
    expect(message).toContain("Em novembro de 2026");
    expect(message).toContain("121,33");
    expect(message).not.toContain("Não há dados suficientes");
    expect(message).not.toContain("Hoje, à taxa já publicada");
    expect(message).not.toContain("Projeção para o mês inteiro");
  });

  it("defaults to the current month in São Paulo and falls back to requested report labels", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-01T01:00:00Z"));
    read.getMyFinancialSummary.mockResolvedValue({
      month: null,
      summary: { income: "100.00", expenses: null, periodResult: null },
      comparison: {
        baselineMonth: null,
        baseline: { income: "55.00", expenses: null, periodResult: null },
        delta: { income: "45.00", expenses: null, periodResult: null },
      },
    });
    try {
      const { message } = await ask({ intent: "finance-compare" });
      expect(read.getMyFinancialSummary).toHaveBeenCalledWith(
        "signed-in-owner",
        "2026-12",
        "2026-11",
      );
      expect(message).toContain("dezembro de 2026 × novembro de 2026");
      expect(message).toContain("45,00");
      expect(message).toContain("sem dados");
    } finally {
      vi.useRealTimers();
    }
  });

  it("reports only total monthly expenses when requested, then compares the exact provided months", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-01T01:00:00Z"));
    const request = { intent: "finance-compare", financeView: "expenses" };
    read.getMyFinancialSummary
      .mockResolvedValueOnce({ summary: { expenses: "100.00" } })
      .mockResolvedValueOnce({
        summary: { expenses: null },
        comparison: {
          baseline: { expenses: "100.00" },
          delta: { expenses: null },
        },
      });
    try {
      expect(await ask(request)).toMatchObject({
        message: expect.stringContaining("dezembro de 2026 somam"),
        financeContext: { month: "2026-12" },
      });
      const result = await ask({
        ...request,
        month: "2026-11",
        compareMonth: "2026-12",
      });
      expect(result.financeContext).toEqual({
        month: "2026-11",
        compareMonth: "2026-12",
      });
      expect(result.message).toContain(
        "Isso não significa que você não gastou",
      );
      expect(result.message).toContain(
        "Diferença (mês consultado menos referência): sem dados",
      );
      expect(read.getMyFinancialSummary).toHaveBeenNthCalledWith(
        1,
        "signed-in-owner",
        "2026-12",
        undefined,
      );
      expect(read.getMyFinancialSummary).toHaveBeenNthCalledWith(
        2,
        "signed-in-owner",
        "2026-11",
        "2026-12",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("ranks the three main category changes by absolute value, including category changes in both directions", async () => {
    const row = (categoryId: string, categoryName: string, amount: string) => ({
      categoryId,
      categoryName,
      amount,
    });
    const overview = (...expenses: ReturnType<typeof row>[]) => ({
      summary: { expenses: "1000.00" },
      categoryBreakdown: { expenses },
    });
    read.getMyFinancialSummary
      .mockResolvedValueOnce(
        overview(
          row("a", "Mercado", "700.00"),
          row("b", "Saúde", "200.00"),
          row("d", "Lazer", "100.00"),
          row("f", "Sem mudança", "30.00"),
        ),
      )
      .mockResolvedValueOnce(
        overview(
          row("a", "Mercado antigo", "100.00"),
          row("c", "Transporte", "200.00"),
          row("e", "Outros", "10.00"),
          row("f", "Sem mudança", "30.00"),
        ),
      );
    const result = await ask({
      intent: "finance-compare",
      month: "2026-12",
      compareMonth: "2026-11",
      financeView: "expense-drivers",
      userId: "spoof",
    });
    const lines = result.message.split("\n");
    expect(lines[0]).toContain("dezembro de 2026 × novembro de 2026");
    expect(lines[1]).toMatch(/Mercado: .*600,00 a mais/);
    expect(lines[2]).toMatch(/Saúde: .*200,00 a mais/);
    expect(lines[3]).toMatch(/Transporte: .*200,00 a menos/);
    expect(lines[4]).toContain("sem compras de cartão");
    expect(result.message).not.toMatch(
      /Mercado antigo|Lazer|Outros|Sem mudança/,
    );
    expect(read.getMyFinancialSummary.mock.calls).toEqual([
      ["signed-in-owner", "2026-12"],
      ["signed-in-owner", "2026-11"],
    ]);
  });

  it.each([
    [null, "0.00", "faltam registros"],
    ["0.00", null, "faltam registros"],
    ["0.00", "0.00", "Não houve variação"],
  ])(
    "avoids invented category drivers when values are %s and %s",
    async (a, b, expected) => {
      read.getMyFinancialSummary
        .mockResolvedValueOnce({
          summary: { expenses: a },
          categoryBreakdown: { expenses: [] },
        })
        .mockResolvedValueOnce({
          summary: { expenses: b },
          categoryBreakdown: { expenses: [] },
        });
      const result = await ask({
        intent: "finance-compare",
        month: "2026-01",
        financeView: "expense-drivers",
      });
      expect(result.message).toContain(expected);
      expect(result.financeContext).toEqual({
        month: "2026-01",
        compareMonth: "2025-12",
      });
    },
  );

  it("does not invent a difference when the data source has no comparison", async () => {
    read.getMyFinancialSummary.mockResolvedValue({
      month: "2026-11",
      summary: { income: null, expenses: null, periodResult: null },
    });
    await expect(
      ask({
        intent: "finance-compare",
        month: "2026-11",
        compareMonth: "2026-06",
      }),
    ).resolves.toMatchObject({
      message: "Não consegui comparar os dois meses com os dados registrados.",
    });
    expect(read.getMyFinancialSummary).toHaveBeenCalledWith(
      "signed-in-owner",
      "2026-11",
      "2026-06",
    );
  });

  it.each([
    ["missing", "Não encontrei objetivos sem saldo observado"],
    ["oldest", "não encontrei datas de saldo observado"],
    ["progress", "não tenho metas e saldos suficientes"],
  ])("explains an empty %s view", async (review, phrase) => {
    read.getMyObjectives.mockResolvedValue({
      objectives:
        review === "progress"
          ? [{ name: "Sem meta definida", progressPercent: null }]
          : [],
    });
    const { message } = await ask({ intent: "objective-review", review });
    expect(message).toContain(phrase);
  });

  it("limits objective details and discloses how many matching entries are omitted", async () => {
    read.getMyObjectives.mockResolvedValue({
      objectives: Array.from({ length: 10 }, (_, index) => ({
        name: `Objetivo ${index + 1}`,
      })),
    });
    const { message } = await ask({
      intent: "objective-review",
      review: "missing",
    });
    expect(message).toContain("Objetivo 8");
    expect(message).not.toContain("Objetivo 9");
    expect(message).toContain("E mais 2 objetivo(s)");
  });
});

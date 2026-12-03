import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  registerTool: vi.fn(),
  getMyFinancialSummary: vi.fn(),
  listMyFinancialEntries: vi.fn(),
  getMyPortfolio: vi.fn(),
  listMyManualPositions: vi.fn(),
  getMyEmergencyReserve: vi.fn(),
  getMyEmergencyReserveYield: vi.fn(),
  getMyObjectives: vi.fn(),
  getMyLongTermStrategy: vi.fn(),
  getMyPortfolioAllocation: vi.fn(),
  getMyMonthlyPortfolioReview: vi.fn(),
  getMyOperations: vi.fn(),
  simulateMyObjectiveProjection: vi.fn(),
  getMarketQuotes: vi.fn(),
}));

vi.mock("@/backend/services/mcp-portfolio-tools.service", () => ({
  mcpPortfolioToolsService: {
    getMyFinancialSummary: mocks.getMyFinancialSummary,
    listMyFinancialEntries: mocks.listMyFinancialEntries,
    getMyPortfolio: mocks.getMyPortfolio,
    listMyManualPositions: mocks.listMyManualPositions,
    getMyEmergencyReserve: mocks.getMyEmergencyReserve,
    getMyEmergencyReserveYield: mocks.getMyEmergencyReserveYield,
    getMyObjectives: mocks.getMyObjectives,
    getMyLongTermStrategy: mocks.getMyLongTermStrategy,
    getMyPortfolioAllocation: mocks.getMyPortfolioAllocation,
    getMyMonthlyPortfolioReview: mocks.getMyMonthlyPortfolioReview,
    getMyOperations: mocks.getMyOperations,
    simulateMyObjectiveProjection: mocks.simulateMyObjectiveProjection,
    getMarketQuotes: mocks.getMarketQuotes,
  },
}));

import { McpPortfolioReadToolsController } from "@/backend/controllers/mcp-portfolio-read-tools.controller";

describe("McpPortfolioReadToolsController", () => {
  const controller = new McpPortfolioReadToolsController();
  const tools = new Map<string, (...args: never[]) => Promise<unknown>>();
  const schemas = new Map<
    string,
    {
      description?: string;
      inputSchema: { safeParse: (value: unknown) => { success: boolean } };
    }
  >();

  beforeEach(() => {
    vi.clearAllMocks();
    tools.clear();
    schemas.clear();
    mocks.registerTool.mockImplementation(
      (
        name: string,
        schema: unknown,
        handler: (...args: never[]) => Promise<unknown>,
      ) => {
        tools.set(name, handler);
        schemas.set(
          name,
          schema as {
            description?: string;
            inputSchema: {
              safeParse: (value: unknown) => { success: boolean };
            };
          },
        );
      },
    );
  });

  it("registers only read-only own-account tools and forwards trusted ownership", async () => {
    mocks.getMyPortfolio.mockResolvedValue({ positionCount: 0, movements: [] });
    mocks.listMyManualPositions.mockResolvedValue([]);
    mocks.getMyEmergencyReserve.mockResolvedValue({
      hasObservedBalance: false,
      balanceCents: null,
      balanceDate: null,
      monthlyExpenses: null,
      targetMonths: null,
      coveredMonths: null,
      progressPercent: null,
      remainingAmount: null,
    });
    mocks.getMyEmergencyReserveYield.mockResolvedValue({ status: "scenario" });
    mocks.getMyObjectives.mockResolvedValue({ objectives: [] });
    mocks.getMyLongTermStrategy.mockResolvedValue({ allocationActive: false });
    mocks.getMyPortfolioAllocation.mockResolvedValue({ positionCount: 0 });
    mocks.getMyMonthlyPortfolioReview.mockResolvedValue({
      status: "no_history",
    });
    mocks.getMyOperations.mockResolvedValue({ operationCount: 0 });
    mocks.simulateMyObjectiveProjection.mockResolvedValue({
      projectedNominalAmount: 1000,
    });
    mocks.getMarketQuotes.mockResolvedValue({ results: [] });
    mocks.getMyFinancialSummary.mockResolvedValue({ month: "2026-11" });
    mocks.listMyFinancialEntries.mockResolvedValue({ entries: [] });
    controller.register(
      { registerTool: mocks.registerTool } as never,
      "owner-1",
      "req-1",
    );

    const portfolio = await tools.get("get_my_portfolio")?.();
    const manualPositions = await tools.get("list_my_manual_positions")?.();
    const reserve = await tools.get("get_my_emergency_reserve")?.();
    const objectivesQuery = { tracking: "missing", sortBy: "progress_desc" };
    const objectives = await tools.get("get_my_objectives")?.(
      objectivesQuery as never,
    );
    const strategy = await tools.get("get_my_long_term_strategy")?.();
    const allocation = await tools.get("get_my_portfolio_allocation")?.();
    const monthlyReview = await tools.get(
      "get_my_monthly_portfolio_review",
    )?.();
    const operations = await tools.get(
      "get_my_operations_and_reconciliation",
    )?.();
    const projectionInput = {
      mode: "project_balance",
      startingAmount: 0,
      monthlyContribution: 100,
      horizonYears: 1,
      annualReturnPercent: 5,
      annualInflationPercent: 3,
      adjustContributionsForInflation: false,
    };
    const projection = await tools.get("simulate_objective_projection")?.(
      projectionInput as never,
    );
    const marketQuotes = await tools.get("get_b3_market_quotes")?.({
      tickers: ["ABCD3", "ABCD4"],
    } as never);
    const financeSummary = await tools.get("get_my_financial_summary")?.({
      month: "2026-11",
      compareMonth: "2026-10",
    } as never);
    const yieldInput = { month: "2026-11", cdiPercentage: 102 };
    const reserveYield = await tools.get("get_my_emergency_reserve_yield")?.(
      yieldInput as never,
    );
    const financeEntries = await tools.get("list_my_financial_entries")?.({
      month: "2026-11",
      page: 2,
      pageSize: 10,
      kind: "EXPENSE",
      category: "Moradia",
    } as never);

    expect([...tools.keys()]).toEqual([
      "get_my_financial_summary",
      "list_my_financial_entries",
      "get_my_portfolio",
      "list_my_manual_positions",
      "get_my_emergency_reserve",
      "get_my_emergency_reserve_yield",
      "get_my_objectives",
      "get_my_long_term_strategy",
      "get_my_portfolio_allocation",
      "get_my_monthly_portfolio_review",
      "get_my_operations_and_reconciliation",
      "simulate_objective_projection",
      "get_b3_market_quotes",
    ]);
    expect(mocks.getMyFinancialSummary).toHaveBeenCalledWith(
      "owner-1",
      "2026-11",
      "2026-10",
    );
    expect(mocks.getMyEmergencyReserveYield).toHaveBeenCalledWith(
      "owner-1",
      yieldInput,
      "req-1",
    );
    expect(reserveYield).toMatchObject({
      content: [{ text: JSON.stringify({ status: "scenario" }) }],
    });
    expect(
      schemas
        .get("get_my_emergency_reserve_yield")
        ?.inputSchema.safeParse({ month: "2026-13", cdiPercentage: -1 })
        .success,
    ).toBe(false);
    expect(
      schemas
        .get("get_my_financial_summary")
        ?.inputSchema.safeParse({ compareMonth: "2026-13" }).success,
    ).toBe(false);
    expect(mocks.listMyFinancialEntries).toHaveBeenCalledWith("owner-1", {
      month: "2026-11",
      page: 2,
      pageSize: 10,
      kind: "EXPENSE",
      category: "Moradia",
    });
    expect(
      schemas.get("list_my_financial_entries")?.inputSchema.safeParse({
        month: "2026-11",
        page: 1,
        pageSize: 50,
        kind: "EXPENSE",
        category: "Moradia",
      }).success,
    ).toBe(true);
    expect(
      schemas.get("list_my_financial_entries")?.inputSchema.safeParse({
        month: "2026-13",
        page: 1,
        pageSize: 51,
      }).success,
    ).toBe(false);
    expect(schemas.get("get_my_emergency_reserve")?.description).toMatch(
      /saldo informado mais recente e sua data.*posições da carteira são independentes/iu,
    );
    expect(schemas.get("get_my_objectives")?.description).toMatch(
      /saldo informado mais recente.*sem observação, currentValue é null.*não são somados ao patrimônio/u,
    );
    expect(mocks.getMyPortfolio).toHaveBeenCalledWith("owner-1", "req-1");
    expect(mocks.listMyManualPositions).toHaveBeenCalledWith(
      "owner-1",
      "req-1",
    );
    expect(mocks.getMyEmergencyReserve).toHaveBeenCalledWith(
      "owner-1",
      "req-1",
    );
    expect(mocks.getMyObjectives).toHaveBeenCalledWith(
      "owner-1",
      "req-1",
      objectivesQuery,
    );
    expect(mocks.getMyLongTermStrategy).toHaveBeenCalledWith(
      "owner-1",
      "req-1",
    );
    expect(mocks.getMyPortfolioAllocation).toHaveBeenCalledWith(
      "owner-1",
      "req-1",
    );
    expect(mocks.getMyMonthlyPortfolioReview).toHaveBeenCalledWith(
      "owner-1",
      undefined,
      "req-1",
    );
    expect(mocks.getMyOperations).toHaveBeenCalledWith("owner-1", "req-1");
    expect(mocks.simulateMyObjectiveProjection).toHaveBeenCalledWith(
      "owner-1",
      projectionInput,
    );
    expect(mocks.getMarketQuotes).toHaveBeenCalledWith(
      ["ABCD3", "ABCD4"],
      "req-1",
    );
    expect(financeSummary).toEqual({
      content: [{ type: "text", text: JSON.stringify({ month: "2026-11" }) }],
    });
    expect(financeEntries).toEqual({
      content: [{ type: "text", text: JSON.stringify({ entries: [] }) }],
    });
    expect(portfolio).toEqual({
      content: [
        {
          type: "text",
          text: JSON.stringify({ positionCount: 0, movements: [] }),
        },
      ],
    });
    expect(manualPositions).toEqual({
      content: [{ type: "text", text: "[]" }],
    });
    expect(reserve).toEqual({
      content: [
        {
          type: "text",
          text: JSON.stringify({
            hasObservedBalance: false,
            balanceCents: null,
            balanceDate: null,
            monthlyExpenses: null,
            targetMonths: null,
            coveredMonths: null,
            progressPercent: null,
            remainingAmount: null,
          }),
        },
      ],
    });
    expect(objectives).toEqual({
      content: [{ type: "text", text: JSON.stringify({ objectives: [] }) }],
    });
    expect(strategy).toEqual({
      content: [
        { type: "text", text: JSON.stringify({ allocationActive: false }) },
      ],
    });
    expect(allocation).toEqual({
      content: [{ type: "text", text: JSON.stringify({ positionCount: 0 }) }],
    });
    expect(monthlyReview).toEqual({
      content: [
        { type: "text", text: JSON.stringify({ status: "no_history" }) },
      ],
    });
    expect(operations).toEqual({
      content: [{ type: "text", text: JSON.stringify({ operationCount: 0 }) }],
    });
    expect(projection).toEqual({
      content: [
        {
          type: "text",
          text: JSON.stringify({ projectedNominalAmount: 1000 }),
        },
      ],
    });
    expect(marketQuotes).toEqual({
      content: [{ type: "text", text: JSON.stringify({ results: [] }) }],
    });
    const marketSchema = schemas.get("get_b3_market_quotes");
    expect(
      marketSchema?.inputSchema.safeParse({ tickers: ["ABCD3"] }).success,
    ).toBe(true);
    expect(
      marketSchema?.inputSchema.safeParse({
        tickers: Array(11).fill("ABCD3"),
      }).success,
    ).toBe(false);
    expect(
      marketSchema?.inputSchema.safeParse({ tickers: ["INVALID"] }).success,
    ).toBe(false);
  });

  it("maps service failures to a safe MCP error", async () => {
    mocks.getMyPortfolio.mockRejectedValue(new Error("private db detail"));
    controller.register(
      { registerTool: mocks.registerTool } as never,
      "owner-1",
      "req-2",
    );

    const result = await tools.get("get_my_portfolio")?.();

    expect(result).toMatchObject({
      isError: true,
      content: [{ text: "Não foi possível concluir a operação no InvestLab." }],
    });
  });

  it("serializes manual positions and maps manual-position service failures", async () => {
    mocks.listMyManualPositions.mockResolvedValue([
      { id: "manual-1", ticker: "VOO" },
    ]);
    controller.register(
      { registerTool: mocks.registerTool } as never,
      "owner-2",
      "req-3",
    );
    await expect(tools.get("list_my_manual_positions")?.()).resolves.toEqual({
      content: [
        {
          type: "text",
          text: JSON.stringify([{ id: "manual-1", ticker: "VOO" }]),
        },
      ],
    });

    mocks.listMyManualPositions.mockRejectedValue(
      new Error("private db detail"),
    );
    controller.register(
      { registerTool: mocks.registerTool } as never,
      "owner-2",
      "req-4",
    );
    await expect(
      tools.get("list_my_manual_positions")?.(),
    ).resolves.toMatchObject({
      isError: true,
      content: [{ text: "Não foi possível concluir a operação no InvestLab." }],
    });
  });

  it("maps emergency reserve lookup failures to a safe MCP error", async () => {
    mocks.getMyEmergencyReserve.mockRejectedValue(
      new Error("private reserve database detail"),
    );
    controller.register(
      { registerTool: mocks.registerTool } as never,
      "owner-3",
      "req-5",
    );

    await expect(
      tools.get("get_my_emergency_reserve")?.(),
    ).resolves.toMatchObject({
      isError: true,
      content: [{ text: "Não foi possível concluir a operação no InvestLab." }],
    });
  });

  it("accepts an optional month for monthly review and maps failures safely", async () => {
    mocks.getMyMonthlyPortfolioReview.mockResolvedValue({
      selectedPeriod: "2026-08",
      status: "partial",
    });
    controller.register(
      { registerTool: mocks.registerTool } as never,
      "owner-4",
      "req-6",
    );

    await expect(
      tools.get("get_my_monthly_portfolio_review")?.({
        period: "2026-08",
      } as never),
    ).resolves.toEqual({
      content: [
        {
          type: "text",
          text: JSON.stringify({
            selectedPeriod: "2026-08",
            status: "partial",
          }),
        },
      ],
    });
    expect(mocks.getMyMonthlyPortfolioReview).toHaveBeenCalledWith(
      "owner-4",
      "2026-08",
      "req-6",
    );

    mocks.getMyMonthlyPortfolioReview.mockRejectedValue(
      new Error("private detail"),
    );
    controller.register(
      { registerTool: mocks.registerTool } as never,
      "owner-4",
      "req-7",
    );
    await expect(
      tools.get("get_my_monthly_portfolio_review")?.({
        period: "2026-08",
      } as never),
    ).resolves.toMatchObject({
      isError: true,
      content: [{ text: "Não foi possível concluir a operação no InvestLab." }],
    });
  });

  it("maps failures from every remaining read tool to safe MCP errors", async () => {
    controller.register(
      { registerTool: mocks.registerTool } as never,
      "owner-5",
      "req-8",
    );

    const failingTools = [
      ["get_my_financial_summary", mocks.getMyFinancialSummary],
      ["get_my_emergency_reserve_yield", mocks.getMyEmergencyReserveYield],
      ["list_my_financial_entries", mocks.listMyFinancialEntries],
      ["get_my_objectives", mocks.getMyObjectives],
      ["get_my_long_term_strategy", mocks.getMyLongTermStrategy],
      ["get_my_portfolio_allocation", mocks.getMyPortfolioAllocation],
      ["get_my_operations_and_reconciliation", mocks.getMyOperations],
      ["simulate_objective_projection", mocks.simulateMyObjectiveProjection],
      ["get_b3_market_quotes", mocks.getMarketQuotes],
    ] as const;

    for (const [toolName, serviceMethod] of failingTools) {
      serviceMethod.mockRejectedValue(new Error("private database detail"));
      const input =
        toolName === "get_b3_market_quotes"
          ? { tickers: ["ABCD3"] }
          : toolName === "get_my_financial_summary"
            ? { month: "2026-11" }
            : toolName === "list_my_financial_entries"
              ? { page: 1, pageSize: 25 }
              : toolName === "simulate_objective_projection"
                ? { mode: "project_balance" }
                : undefined;
      await expect(
        tools.get(toolName)?.(input as never),
      ).resolves.toMatchObject({
        isError: true,
        content: [
          { text: "Não foi possível concluir a operação no InvestLab." },
        ],
      });
    }
  });
});

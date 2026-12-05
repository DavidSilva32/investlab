import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const repositories = vi.hoisted(() => ({
  listCategories: vi.fn(),
  listEntries: vi.fn(),
  listDeclaredStatementPeriods: vi.fn(),
  findCategory: vi.fn(),
  findEntry: vi.fn(),
  createEntry: vi.fn(),
  updateEntry: vi.fn(),
  saveEntryWithRecurrence: vi.fn(),
  deleteEntry: vi.fn(),
  listRecurrences: vi.fn(),
  findRecurrence: vi.fn(),
  listOccurrencesForFinancialPeriod: vi.fn(),
  getCurrentClose: vi.fn(),
  saveMonthClose: vi.fn(),
  listRelations: vi.fn(),
}));

vi.mock("@/backend/repositories/financial.repository", () => ({
  financialRepository: {
    listCategories: repositories.listCategories,
    listEntries: repositories.listEntries,
    listDeclaredStatementPeriods: repositories.listDeclaredStatementPeriods,
    findCategory: repositories.findCategory,
    findEntry: repositories.findEntry,
    createEntry: repositories.createEntry,
    updateEntry: repositories.updateEntry,
    saveEntryWithRecurrence: repositories.saveEntryWithRecurrence,
    deleteEntry: repositories.deleteEntry,
  },
}));

vi.mock("@/backend/repositories/financial-recurrences.repository", () => ({
  financialRecurrencesRepository: {
    listRecurrences: repositories.listRecurrences,
    findRecurrence: repositories.findRecurrence,
    listOccurrencesForFinancialPeriod:
      repositories.listOccurrencesForFinancialPeriod,
  },
}));

vi.mock("@/backend/repositories/financial-month-close.repository", () => ({
  financialMonthCloseRepository: {
    getCurrent: repositories.getCurrentClose,
    closeMonth: repositories.saveMonthClose,
  },
}));

vi.mock("@/backend/repositories/financial-entry-relations.repository", () => ({
  financialEntryRelationsRepository: {
    listForEntries: repositories.listRelations,
  },
}));

import { FinancialService } from "@/backend/services/financial.service";

const defaultCategory = {
  id: "11111111-1111-4111-8111-111111111111",
  userId: null,
  kind: "INCOME",
  name: "Salário",
  originalName: "Salário",
  isDefault: true,
  active: true,
};

const ownedCategory = {
  id: "22222222-2222-4222-8222-222222222222",
  userId: "owner",
  kind: "EXPENSE",
  name: "Moradia",
  originalName: "Moradia",
  isDefault: false,
  active: true,
};

const defaultExpenseCategory = {
  id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  userId: null,
  kind: "EXPENSE",
  name: "Alimentação",
  originalName: "Alimentação",
  isDefault: true,
  active: true,
};

function entry(
  overrides: Partial<{
    id: string;
    kind: string;
    description: string;
    categoryId: string;
    categoryName: string;
    channel: "MANUAL" | "ACCOUNT" | "CARD";
    sourceCategory: string | null;
    cardSettlementStatus: "AGGREGATE" | "LINKED" | "NOT_RELATED" | null;
    expectedAmount: string | null;
    expectedDate: string | null;
    actualAmount: string | null;
    actualDate: string | null;
    accountAlias: string | null;
    reviewStatus: "NONE" | "REVERSAL_PENDING";
  }> = {},
) {
  return {
    id: "33333333-3333-4333-8333-333333333333",
    userId: "owner",
    kind: "EXPENSE",
    description: "Conta de luz",
    categoryId: ownedCategory.id,
    categoryName: "Moradia",
    channel: "MANUAL" as const,
    sourceCategory: null,
    cardSettlementStatus: null,
    expectedAmount: "100.00",
    expectedDate: "2026-10-10",
    actualAmount: "105.00",
    actualDate: "2026-10-11",
    accountAlias: null,
    reviewStatus: "NONE" as const,
    createdAt: new Date("2026-10-01T12:00:00.000Z"),
    updatedAt: new Date("2026-10-11T12:00:00.000Z"),
    ...overrides,
  };
}

function recurringExpense(
  overrides: Partial<{
    id: string;
    description: string;
    category: string | null;
    amount: string;
    frequency: string;
    firstDueDate: string;
    essential: boolean;
    kind: "INCOME" | "EXPENSE";
    active: boolean;
  }> = {},
) {
  return {
    id: "44444444-4444-4444-8444-444444444444",
    userId: "owner",
    description: "Aluguel",
    category: "Moradia",
    amount: "100.00",
    frequency: "MONTHLY",
    firstDueDate: "2026-01-10",
    essential: true,
    kind: "EXPENSE" as const,
    active: true,
    createdAt: new Date("2026-01-01T12:00:00.000Z"),
    updatedAt: new Date("2026-01-01T12:00:00.000Z"),
    ...overrides,
  };
}

function occurrence(
  overrides: Partial<{
    id: string;
    recurrenceId: string;
    dueDate: string;
    expectedAmount: string;
    actualAmount: string | null;
    actualDate: string | null;
    realizedAt: Date | null;
  }> = {},
) {
  return {
    id: "55555555-5555-4555-8555-555555555555",
    userId: "owner",
    recurrenceId: recurringExpense().id,
    dueDate: "2026-10-10",
    expectedAmount: "100.00",
    actualAmount: "110.00",
    actualDate: "2026-10-12",
    realizedAt: new Date("2026-10-12T12:00:00.000Z"),
    createdAt: new Date("2026-10-12T12:00:00.000Z"),
    updatedAt: new Date("2026-10-12T12:00:00.000Z"),
    ...overrides,
  };
}

describe("FinancialService", () => {
  const service = new FinancialService();

  afterEach(() => vi.useRealTimers());

  beforeEach(() => {
    vi.resetAllMocks();
    repositories.listCategories.mockResolvedValue([
      defaultCategory,
      defaultExpenseCategory,
      ownedCategory,
    ]);
    repositories.listEntries.mockResolvedValue([]);
    repositories.findCategory.mockImplementation(
      async (id) =>
        [defaultCategory, ownedCategory].find((value) => value.id === id) ??
        null,
    );
    repositories.findEntry.mockResolvedValue(entry());
    repositories.createEntry.mockImplementation(async (value) => value);
    repositories.updateEntry.mockImplementation(async (_id, value) => value);
    repositories.saveEntryWithRecurrence.mockImplementation(
      async (_id, input, recurrence) => ({
        ...input,
        recurrenceId: "77777777-7777-4777-8777-777777777777",
        recurrence,
      }),
    );
    repositories.deleteEntry.mockImplementation(async (id) => ({ id }));
    repositories.listRecurrences.mockResolvedValue([]);
    repositories.findRecurrence.mockResolvedValue(recurringExpense());
    repositories.listOccurrencesForFinancialPeriod.mockResolvedValue([]);
    repositories.getCurrentClose.mockResolvedValue(null);
    repositories.saveMonthClose.mockImplementation(
      async (_month, loadTotals) => ({
        status: "closed",
        closedAt: "2026-11-18T12:00:00.000Z",
        totals: await loadTotals(),
      }),
    );
    repositories.listRelations.mockResolvedValue([]);
    repositories.listDeclaredStatementPeriods.mockResolvedValue([]);
  });

  it("lists categories and validates the month when listing entries", async () => {
    await expect(service.listCategories()).resolves.toEqual([
      defaultCategory,
      defaultExpenseCategory,
      ownedCategory,
    ]);
    await expect(service.listEntries(undefined)).rejects.toMatchObject({
      statusCode: 400,
    });
    await expect(service.listEntries("2026-10")).resolves.toEqual({
      month: "2026-10",
      entries: [],
    });
    expect(repositories.listEntries).toHaveBeenCalledWith(
      "2026-10-01",
      "2026-10-31",
    );
  });

  it("validates and creates forecast-only, realized-only, or combined entries", async () => {
    await expect(service.createEntry({})).rejects.toMatchObject({
      statusCode: 400,
    });
    await expect(
      service.createEntry({
        kind: "EXPENSE",
        description: "Conta",
        categoryId: ownedCategory.id,
        expectedAmount: 10,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      service.createEntry({
        kind: "EXPENSE",
        description: "Conta",
        categoryId: ownedCategory.id,
        expectedAmount: 10,
        expectedDate: "2026-02-30",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    repositories.findCategory.mockResolvedValueOnce(null);
    await expect(
      service.createEntry({
        kind: "EXPENSE",
        description: "Conta",
        categoryId: ownedCategory.id,
        actualAmount: 10,
        actualDate: "2026-10-10",
      }),
    ).rejects.toMatchObject({ statusCode: 404 });
    repositories.findCategory.mockResolvedValueOnce({
      ...ownedCategory,
      active: false,
    });
    await expect(
      service.createEntry({
        kind: "EXPENSE",
        description: "Conta",
        categoryId: ownedCategory.id,
        actualAmount: 10,
        actualDate: "2026-10-10",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      service.createEntry({
        kind: "INCOME",
        description: "Conta",
        categoryId: ownedCategory.id,
        actualAmount: 10,
        actualDate: "2026-10-10",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      service.createEntry({
        kind: "INCOME",
        description: "Salário",
        categoryId: defaultCategory.id,
        expectedAmount: 2500,
        expectedDate: "2026-10-05",
        actualAmount: 2400,
        actualDate: "2026-10-05",
      }),
    ).resolves.toMatchObject({
      kind: "INCOME",
      expectedAmount: "2500.00",
      expectedDate: "2026-10-05",
      actualAmount: "2400.00",
      actualDate: "2026-10-05",
    });
    await expect(
      service.createEntry({
        kind: "EXPENSE",
        description: "Despesa planejada",
        categoryId: ownedCategory.id,
        expectedAmount: 10,
        expectedDate: "2026-10-30",
      }),
    ).resolves.toMatchObject({
      actualAmount: null,
      actualDate: null,
      expectedAmount: "10.00",
      expectedDate: "2026-10-30",
    });
  });

  it("updates only owner entries and permits keeping a historical inactive category", async () => {
    const sameCategory = { ...ownedCategory, active: false };
    repositories.findCategory.mockResolvedValueOnce(sameCategory);
    await expect(
      service.updateEntry({
        id: entry().id,
        kind: "EXPENSE",
        description: "Conta de luz revisada",
        categoryId: ownedCategory.id,
        actualAmount: 105,
        actualDate: "2026-10-12",
      }),
    ).resolves.toMatchObject({ actualAmount: "105.00" });
    expect(repositories.updateEntry).toHaveBeenCalledWith(
      entry().id,
      expect.objectContaining({
        expectedAmount: null,
        expectedDate: null,
        actualAmount: "105.00",
        actualDate: "2026-10-12",
      }),
    );
  });

  it("validates and persists an explicit recurrence link on a financial entry", async () => {
    const recurrence = {
      ...recurringExpense(),
      categoryId: ownedCategory.id,
    };
    repositories.findRecurrence.mockResolvedValue(recurrence);
    const expectedDate = "2026-10-10";
    const categoryId = ownedCategory.id;
    await expect(
      service.createEntry({
        kind: "EXPENSE",
        description: "Aluguel",
        categoryId,
        recurrenceId: recurrence.id,
        expectedAmount: 550,
        expectedDate,
      }),
    ).resolves.toMatchObject({ recurrenceId: recurrence.id });
    expect(repositories.findRecurrence).toHaveBeenCalledWith(recurrence.id);
    expect(repositories.createEntry).toHaveBeenCalledWith(
      expect.objectContaining({ recurrenceId: recurrence.id }),
    );

    await expect(
      service.createEntry({
        kind: "INCOME",
        description: "Aluguel",
        categoryId: ownedCategory.id,
        recurrenceId: recurrence.id,
        expectedAmount: 550,
        expectedDate,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    repositories.findCategory.mockResolvedValueOnce(defaultExpenseCategory);
    await expect(
      service.updateEntry({
        id: entry().id,
        kind: "EXPENSE",
        description: "Aluguel",
        categoryId: defaultExpenseCategory.id,
        recurrenceId: recurrence.id,
        expectedAmount: 550,
        expectedDate,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    repositories.findRecurrence.mockResolvedValueOnce(null);
    await expect(
      service.createEntry({
        kind: "EXPENSE",
        description: "Aluguel",
        categoryId,
        recurrenceId: recurrence.id,
        expectedAmount: 550,
        expectedDate,
      }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("saves launch and recurrence together and validates recurrence configuration", async () => {
    const body = {
      kind: "EXPENSE",
      description: "Aluguel",
      categoryId: ownedCategory.id,
      expectedAmount: 550,
      expectedDate: "2026-10-10",
      recurrence: {
        frequency: "MONTHLY",
        firstDueDate: "2026-11-10",
        essential: true,
      },
    };

    await expect(service.createEntry(body)).resolves.toMatchObject({
      recurrenceId: "77777777-7777-4777-8777-777777777777",
    });
    expect(repositories.saveEntryWithRecurrence).toHaveBeenCalledWith(
      null,
      expect.objectContaining({ expectedAmount: "550.00" }),
      {
        amount: "550.00",
        categoryId: ownedCategory.id,
        description: "Aluguel",
        essential: true,
        firstDueDate: "2026-11-10",
        frequency: "MONTHLY",
        kind: "EXPENSE",
      },
    );

    repositories.findEntry.mockResolvedValueOnce(entry());
    await expect(
      service.updateEntry({
        ...body,
        id: entry().id,
      }),
    ).resolves.toMatchObject({
      recurrenceId: "77777777-7777-4777-8777-777777777777",
    });
    expect(repositories.saveEntryWithRecurrence).toHaveBeenLastCalledWith(
      entry().id,
      expect.objectContaining({ expectedAmount: "550.00" }),
      expect.objectContaining({ frequency: "MONTHLY" }),
    );

    await expect(
      service.createEntry({
        ...body,
        actualAmount: 540,
        actualDate: "2026-11-10",
        recurrence: { ...body.recurrence, firstDueDate: "2026-11-10" },
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    repositories.findCategory.mockResolvedValueOnce(defaultCategory);
    await expect(
      service.createEntry({
        ...body,
        kind: "INCOME",
        recurrence: { ...body.recurrence, essential: true },
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      service.createEntry({
        ...body,
        recurrenceId: recurringExpense().id,
      }),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(repositories.saveEntryWithRecurrence).toHaveBeenCalledTimes(2);

    repositories.findEntry.mockResolvedValueOnce(entry());
    await expect(
      service.updateEntry({
        ...body,
        id: entry().id,
        recurrenceId: recurringExpense().id,
      }),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(repositories.saveEntryWithRecurrence).toHaveBeenCalledTimes(2);

    repositories.findEntry.mockResolvedValueOnce(entry());
    await expect(
      service.updateEntry({
        ...body,
        id: entry().id,
        recurrence: { ...body.recurrence, firstDueDate: "2026-02-30" },
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(repositories.saveEntryWithRecurrence).toHaveBeenCalledTimes(2);
  });

  it("allows an income recurrence when it is not marked essential", async () => {
    repositories.findCategory.mockResolvedValueOnce(defaultCategory);

    await expect(
      service.createEntry({
        kind: "INCOME",
        description: "Salário",
        categoryId: defaultCategory.id,
        actualAmount: 5000,
        actualDate: "2026-10-10",
        recurrence: {
          frequency: "MONTHLY",
          firstDueDate: "2026-11-10",
          essential: false,
        },
      }),
    ).resolves.toMatchObject({
      recurrenceId: "77777777-7777-4777-8777-777777777777",
    });
  });

  it("rejects invalid or missing entry updates and deletions", async () => {
    await expect(service.updateEntry({ id: "bad" })).rejects.toMatchObject({
      statusCode: 400,
    });
    repositories.findEntry.mockResolvedValueOnce(null);
    await expect(
      service.updateEntry({
        id: entry().id,
        kind: "EXPENSE",
        description: "X",
        categoryId: ownedCategory.id,
        actualAmount: 1,
        actualDate: "2026-10-01",
      }),
    ).rejects.toMatchObject({ statusCode: 404 });
    repositories.findCategory.mockResolvedValueOnce(null);
    await expect(
      service.updateEntry({
        id: entry().id,
        kind: "EXPENSE",
        description: "X",
        categoryId: ownedCategory.id,
        actualAmount: 1,
        actualDate: "2026-10-01",
      }),
    ).rejects.toMatchObject({ statusCode: 404 });
    repositories.findCategory.mockResolvedValueOnce({
      ...ownedCategory,
      kind: "INCOME",
    });
    await expect(
      service.updateEntry({
        id: entry().id,
        kind: "EXPENSE",
        description: "X",
        categoryId: ownedCategory.id,
        actualAmount: 1,
        actualDate: "2026-10-01",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    repositories.findCategory.mockResolvedValueOnce({
      ...defaultExpenseCategory,
      active: false,
    });
    await expect(
      service.updateEntry({
        id: entry().id,
        kind: "EXPENSE",
        description: "X",
        categoryId: defaultExpenseCategory.id,
        actualAmount: 1,
        actualDate: "2026-10-01",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    repositories.updateEntry.mockResolvedValueOnce(null);
    await expect(
      service.updateEntry({
        id: entry().id,
        kind: "EXPENSE",
        description: "X",
        categoryId: ownedCategory.id,
        actualAmount: 1,
        actualDate: "2026-10-01",
      }),
    ).rejects.toMatchObject({ statusCode: 404 });
    await expect(service.deleteEntry(null)).rejects.toMatchObject({
      statusCode: 400,
    });
    repositories.deleteEntry.mockResolvedValueOnce(null);
    await expect(service.deleteEntry(entry().id)).rejects.toMatchObject({
      statusCode: 404,
    });
    await expect(service.deleteEntry(entry().id)).resolves.toEqual({
      id: entry().id,
    });
  });

  it("aggregates manual and recurring flows without double-counting saved occurrences", async () => {
    const salary = entry({
      kind: "INCOME",
      description: "Salário",
      categoryId: defaultCategory.id,
      categoryName: "Salário",
      expectedAmount: "3000.00",
      expectedDate: "2026-10-05",
      actualAmount: "2900.00",
      actualDate: "2026-10-05",
    });
    const grocery = entry({
      id: "66666666-6666-4666-8666-666666666666",
      description: "Mercado",
      expectedAmount: "500.00",
      expectedDate: "2026-10-15",
      actualAmount: "520.00",
      actualDate: "2026-10-16",
    });
    const planned = entry({
      id: "77777777-7777-4777-8777-777777777777",
      expectedAmount: "120.00",
      expectedDate: "2026-10-20",
      actualAmount: null,
      actualDate: null,
    });
    const realizedOnly = entry({
      id: "abababab-abab-4bab-8bab-abababababab",
      expectedAmount: null,
      expectedDate: null,
      actualAmount: "50.00",
      actualDate: "2026-10-21",
    });
    const realizedLater = entry({
      id: "88888888-8888-4888-8888-888888888888",
      expectedAmount: "80.00",
      expectedDate: "2026-09-30",
      actualAmount: "85.00",
      actualDate: "2026-10-03",
    });
    const currentRecurring = recurringExpense();
    const pausedRecurring = recurringExpense({
      id: "99999999-9999-4999-8999-999999999999",
      description: "Internet",
      amount: "30.00",
      active: false,
    });
    const movedRecurring = recurringExpense({
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      description: "Seguro",
      amount: "20.00",
      active: false,
    });
    const undatedRecurring = recurringExpense({
      id: "acacacac-acac-4cac-8cac-acacacacacac",
      description: "Água",
      amount: "40.00",
      active: false,
    });
    repositories.listEntries.mockResolvedValue([
      salary,
      grocery,
      planned,
      realizedOnly,
      realizedLater,
    ]);
    repositories.listCategories.mockResolvedValue([
      defaultCategory,
      ownedCategory,
    ]);
    repositories.listRecurrences.mockResolvedValue([
      currentRecurring,
      pausedRecurring,
      movedRecurring,
      undatedRecurring,
    ]);
    repositories.listOccurrencesForFinancialPeriod.mockResolvedValue([
      occurrence(),
      occurrence({
        id: "saved-paused",
        recurrenceId: pausedRecurring.id,
        dueDate: "2026-10-02",
        expectedAmount: "30.00",
        actualAmount: "35.00",
        actualDate: "2026-10-13",
      }),
      occurrence({
        id: "saved-paid-later",
        recurrenceId: movedRecurring.id,
        dueDate: "2026-09-30",
        expectedAmount: "20.00",
        actualAmount: "25.00",
        actualDate: "2026-10-03",
      }),
      occurrence({
        id: "saved-without-actual-date",
        recurrenceId: undatedRecurring.id,
        dueDate: "2026-10-25",
        expectedAmount: "40.00",
        actualAmount: "42.00",
        actualDate: null,
      }),
      occurrence({
        id: "saved-outside-selected-period",
        recurrenceId: currentRecurring.id,
        dueDate: "2026-09-05",
        expectedAmount: "5.00",
        actualAmount: "5.00",
        actualDate: "2026-09-06",
      }),
      occurrence({
        id: "missing-expense",
        recurrenceId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      }),
    ]);

    const stated = [{ start: "2026-09-18", end: "2026-10-17" }];
    repositories.listDeclaredStatementPeriods.mockResolvedValueOnce(stated);
    const result = await service.getMonthlyOverview("2026-10");
    expect(repositories.listDeclaredStatementPeriods).toHaveBeenCalledWith(
      "2026-10-01",
      "2026-10-31",
    );
    expect(result.declaredStatementPeriods).toEqual(stated);

    expect(result.summary).toEqual({
      expectedIncome: "3000.00",
      realizedIncome: "2900.00",
      expectedExpenses: "790.00",
      realizedExpenses: "655.00",
      expectedBalance: "2210.00",
      recordedBalance: "2245.00",
      undatedRecurringRealizations: 0,
      completeness: "recorded_only",
    });
    expect(result.entries).toHaveLength(5);
    expect(result.entries[0].categoryName).toBe("Salário");
    expect(result).not.toHaveProperty("recurringOccurrences");
    expect(result.history.months).toHaveLength(12);
    expect(result.history.months[0]).toMatchObject({
      month: "2025-11",
      expectedIncome: null,
      realizedExpenses: null,
      completeness: "recorded_only",
    });
    expect(result.history.months[10]).toMatchObject({
      month: "2026-09",
      expectedExpenses: "105.00",
      realizedExpenses: null,
    });
    expect(result.history.months[11]).toMatchObject({
      month: "2026-10",
      expectedExpenses: "790.00",
      realizedExpenses: "655.00",
      actualRecordCount: 4,
      undatedRecurringRealizations: 0,
    });
    expect(result.history.explanation).toContain("não são tratados como zero");
  });

  it("keeps missing periods and incomplete balances as unknown", async () => {
    repositories.listEntries.mockResolvedValue([
      entry({
        kind: "EXPENSE",
        expectedAmount: null,
        expectedDate: null,
        actualAmount: "12.34",
        actualDate: "2026-01-02",
      }),
    ]);
    await expect(service.getMonthlyOverview("2026-01")).resolves.toMatchObject({
      summary: {
        expectedIncome: null,
        realizedIncome: null,
        expectedExpenses: null,
        realizedExpenses: "12.34",
        recordedBalance: null,
        completeness: "recorded_only",
      },
      history: {
        months: expect.arrayContaining([
          expect.objectContaining({
            month: "2025-02",
            expectedIncome: null,
            realizedIncome: null,
            recordedBalance: null,
          }),
        ]),
      },
    });
  });

  it("excludes all historical card rows but counts account invoice and manual expenses once", async () => {
    repositories.listEntries.mockResolvedValue([
      entry({
        id: "account-income",
        kind: "INCOME",
        channel: "ACCOUNT",
        actualAmount: "50.00",
      }),
      entry({
        id: "account-invoice",
        channel: "ACCOUNT",
        description: "Pagamento fatura Inter",
        categoryName: "Fatura do cartão",
        actualAmount: "100.00",
        cardSettlementStatus: "LINKED",
      }),
      entry({
        id: "manual-income",
        kind: "INCOME",
        channel: "MANUAL",
        actualAmount: "500.00",
      }),
      entry({
        id: "manual-expense",
        channel: "MANUAL",
        actualAmount: "25.00",
      }),
      ...([null, "LINKED", "AGGREGATE", "NOT_RELATED"] as const).map(
        (cardSettlementStatus, index) =>
          entry({
            id: `historical-card-${index}`,
            channel: "CARD",
            actualAmount: "100.00",
            cardSettlementStatus,
          }),
      ),
    ]);

    const result = await service.getMonthlyOverview("2026-10");
    expect(result.summary).toMatchObject({
      realizedIncome: "550.00",
      realizedExpenses: "125.00",
      recordedBalance: "425.00",
    });
    expect(result.entries.map(({ id }) => id)).toEqual([
      "account-income",
      "account-invoice",
      "manual-income",
      "manual-expense",
    ]);
  });

  it("breaks down cash flow by category, excluding confirmed transfers and netting linked reversals", async () => {
    const incomeId = "11111111-1111-4111-8111-111111111111";
    const investmentId = "22222222-2222-4222-8222-222222222222";
    const groceryId = "33333333-3333-4333-8333-333333333333";
    const transferOutId = "44444444-4444-4444-8444-444444444444";
    const transferInId = "55555555-5555-4555-8555-555555555555";
    const reversalId = "66666666-6666-4666-8666-666666666666";
    repositories.listEntries.mockResolvedValue([
      entry({
        id: "99999999-1111-4111-8111-111111111111",
        categoryId: defaultExpenseCategory.id,
        categoryName: "Alimentação",
        actualAmount: "35.00",
        actualDate: "2026-10-31",
      }),
      entry({
        id: incomeId,
        kind: "INCOME",
        categoryId: defaultCategory.id,
        categoryName: "Salário",
        actualAmount: "150.00",
        actualDate: "2026-11-02",
      }),
      entry({
        id: investmentId,
        categoryId: ownedCategory.id,
        categoryName: "Investimentos",
        actualAmount: "100.00",
        actualDate: "2026-11-03",
      }),
      entry({
        id: groceryId,
        categoryId: defaultExpenseCategory.id,
        categoryName: "Alimentação",
        actualAmount: "50.00",
        actualDate: "2026-11-04",
      }),
      entry({
        id: transferOutId,
        kind: "EXPENSE",
        actualAmount: "200.00",
        actualDate: "2026-11-05",
      }),
      entry({
        id: transferInId,
        kind: "INCOME",
        actualAmount: "200.00",
        actualDate: "2026-11-05",
      }),
      entry({
        id: reversalId,
        kind: "INCOME",
        categoryId: defaultCategory.id,
        categoryName: "Outras entradas",
        actualAmount: "20.00",
        actualDate: "2026-11-06",
      }),
    ]);
    repositories.listRelations.mockResolvedValue([
      {
        kind: "TRANSFER",
        entryId: transferOutId,
        relatedEntryId: transferInId,
        entryAmount: "200.00",
        relatedDate: "2026-11-05",
      },
      {
        kind: "REVERSAL",
        entryId: reversalId,
        relatedEntryId: investmentId,
        entryAmount: "20.00",
        relatedDate: "2026-11-03",
      },
    ]);

    const result = await service.getMonthlyOverview("2026-11");

    expect(result.previousExpenseBreakdown).toEqual({
      month: "2026-10",
      expenses: [
        {
          categoryId: defaultExpenseCategory.id,
          categoryName: "Alimentação",
          amount: "35.00",
        },
      ],
    });
    expect(result.categoryBreakdown).toEqual({
      income: [
        {
          categoryId: defaultCategory.id,
          categoryName: "Salário",
          amount: "150.00",
        },
      ],
      expenses: [
        {
          categoryId: ownedCategory.id,
          categoryName: "Investimentos",
          amount: "80.00",
        },
        {
          categoryId: defaultExpenseCategory.id,
          categoryName: "Alimentação",
          amount: "50.00",
        },
      ],
    });
    expect(result.categoryContributions.income).toEqual([
      expect.objectContaining({
        entryId: incomeId,
        amount: "150.00",
        originalAmount: "150.00",
      }),
    ]);
    expect(result.categoryContributions.expenses).toEqual([
      expect.objectContaining({
        entryId: investmentId,
        amount: "80.00",
        originalAmount: "100.00",
      }),
      expect.objectContaining({
        entryId: groceryId,
        amount: "50.00",
        originalAmount: "50.00",
      }),
    ]);
    expect(result.summary).toMatchObject({
      realizedIncome: "150.00",
      realizedExpenses: "130.00",
      recordedBalance: "20.00",
    });
  });

  it("ignores reversal relations whose original expense is absent or excluded", async () => {
    const transferOutId = "11111111-1111-4111-8111-111111111111";
    const transferInId = "22222222-2222-4222-8222-222222222222";
    const reversalId = "33333333-3333-4333-8333-333333333333";
    const validExpense = entry({
      id: "44444444-4444-4444-8444-444444444444",
      actualAmount: "100.00",
      actualDate: "2026-11-10",
    });
    repositories.listEntries.mockResolvedValue([
      validExpense,
      entry({
        id: transferOutId,
        actualAmount: "500.00",
        actualDate: "2026-11-11",
      }),
      entry({
        id: transferInId,
        kind: "INCOME",
        actualAmount: "500.00",
        actualDate: "2026-11-11",
      }),
      entry({
        id: reversalId,
        kind: "INCOME",
        actualAmount: "30.00",
        actualDate: "2026-11-12",
      }),
    ]);
    repositories.listRelations.mockResolvedValue([
      {
        kind: "TRANSFER",
        entryId: transferOutId,
        relatedEntryId: transferInId,
        entryAmount: "500.00",
        relatedDate: "2026-11-11",
      },
      {
        kind: "REVERSAL",
        entryId: reversalId,
        relatedEntryId: transferOutId,
        entryAmount: "20.00",
        relatedDate: "2026-11-11",
      },
      {
        kind: "REVERSAL",
        entryId: reversalId,
        relatedEntryId: "55555555-5555-4555-8555-555555555555",
        entryAmount: "10.00",
        relatedDate: "2026-11-10",
      },
    ]);

    const result = await service.getMonthlyOverview("2026-11");

    expect(result.summary.realizedExpenses).toBe("100.00");
    expect(result.categoryBreakdown.expenses).toEqual([
      {
        categoryId: ownedCategory.id,
        categoryName: "Moradia",
        amount: "100.00",
      },
    ]);
  });

  it("simulates income and expense changes with exact cents without saving data", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-18T12:00:00.000Z"));
    repositories.listEntries.mockResolvedValue([
      entry({
        kind: "INCOME",
        expectedAmount: "8000.00",
        expectedDate: "2026-12-01",
        actualAmount: null,
        actualDate: null,
      }),
      entry({
        kind: "EXPENSE",
        expectedAmount: "6000.00",
        expectedDate: "2026-12-05",
        actualAmount: null,
        actualDate: null,
      }),
    ]);

    await expect(
      service.simulateMonthlyCapacity({
        month: "2026-12",
        incomeCents: "787475",
        expenseCents: "630010",
      }),
    ).resolves.toEqual({
      month: "2026-12",
      realizedIncomeCents: null,
      realizedExpenseCents: null,
      baselineIncomeCents: "800000",
      baselineExpenseCents: "600000",
      baseBalanceCents: "200000",
      incomeCents: "787475",
      expenseCents: "630010",
      simulatedBalanceCents: "157465",
      status: "positive",
      completeness: "recorded_only",
      canSimulateStrategy: true,
    });
    expect(repositories.createEntry).not.toHaveBeenCalled();
    expect(repositories.updateEntry).not.toHaveBeenCalled();
  });

  it("keeps a missing monthly balance unavailable rather than treating it as zero", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-18T12:00:00.000Z"));

    await expect(
      service.simulateMonthlyCapacity({
        month: "2026-12",
      }),
    ).resolves.toMatchObject({
      month: "2026-12",
      baselineIncomeCents: null,
      baselineExpenseCents: null,
      baseBalanceCents: null,
      simulatedBalanceCents: null,
      status: "unavailable",
      completeness: "no_data",
      canSimulateStrategy: false,
    });
  });

  it("classifies zero and negative scenario balances without suggesting investment", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-18T12:00:00.000Z"));
    repositories.listEntries.mockResolvedValue([
      entry({
        kind: "INCOME",
        expectedAmount: "100.00",
        expectedDate: "2026-12-01",
        actualAmount: null,
        actualDate: null,
      }),
      entry({
        kind: "EXPENSE",
        expectedAmount: "100.00",
        expectedDate: "2026-12-02",
        actualAmount: null,
        actualDate: null,
      }),
    ]);
    await expect(
      service.simulateMonthlyCapacity({
        month: "2026-12",
        incomeCents: "10000",
        expenseCents: "10000",
      }),
    ).resolves.toMatchObject({
      simulatedBalanceCents: "0",
      status: "zero",
      canSimulateStrategy: false,
    });
    await expect(
      service.simulateMonthlyCapacity({
        month: "2026-12",
        incomeCents: "9900",
        expenseCents: "10000",
      }),
    ).resolves.toMatchObject({
      simulatedBalanceCents: "-100",
      status: "negative",
      canSimulateStrategy: false,
    });
  });

  it("preserves negative fractional balances in capacity simulation", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-18T12:00:00.000Z"));
    repositories.listEntries.mockResolvedValue([
      entry({
        kind: "INCOME",
        expectedAmount: "100.25",
        expectedDate: "2026-12-01",
        actualAmount: null,
        actualDate: null,
      }),
      entry({
        kind: "EXPENSE",
        expectedAmount: "200.75",
        expectedDate: "2026-12-02",
        actualAmount: null,
        actualDate: null,
      }),
    ]);

    await expect(
      service.simulateMonthlyCapacity({
        month: "2026-12",
        incomeCents: "10025",
        expenseCents: "20075",
      }),
    ).resolves.toMatchObject({
      baseBalanceCents: "-10050",
      simulatedBalanceCents: "-10050",
      status: "negative",
      canSimulateStrategy: false,
    });
  });

  it("includes current-month actual-only entries in the simulation base", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-18T12:00:00.000Z"));
    repositories.listEntries.mockResolvedValue([
      entry({
        kind: "INCOME",
        expectedAmount: "5000.00",
        expectedDate: "2026-11-01",
        actualAmount: null,
        actualDate: null,
      }),
      entry({
        kind: "EXPENSE",
        expectedAmount: "3000.00",
        expectedDate: "2026-11-05",
        actualAmount: null,
        actualDate: null,
      }),
      entry({
        id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
        kind: "EXPENSE",
        expectedAmount: null,
        expectedDate: null,
        actualAmount: "125.50",
        actualDate: "2026-11-12",
      }),
      entry({
        id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
        kind: "INCOME",
        expectedAmount: null,
        expectedDate: null,
        actualAmount: "500.00",
        actualDate: "2026-11-16",
      }),
    ]);

    await expect(
      service.simulateMonthlyCapacity({
        month: "2026-11",
      }),
    ).resolves.toMatchObject({
      realizedIncomeCents: "50000",
      realizedExpenseCents: "12550",
      baselineIncomeCents: "550000",
      baselineExpenseCents: "312550",
      baseBalanceCents: "237450",
      simulatedBalanceCents: null,
      status: "unavailable",
    });
  });

  it.each([
    ["120.25", "20.00", "12025", "2000"],
    ["0.00", null, "0", null],
    [null, "0.00", null, "0"],
  ])(
    "separates realized-only values (%s, %s) from the current month forecast",
    async (income, expenses, incomeCents, expenseCents) => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-11-18T12:00:00.000Z"));
      repositories.listEntries.mockResolvedValue([
        entry({
          kind: "INCOME",
          expectedAmount: null,
          expectedDate: null,
          actualAmount: income,
          actualDate: income === null ? null : "2026-11-02",
        }),
        entry({
          kind: "EXPENSE",
          expectedAmount: null,
          expectedDate: null,
          actualAmount: expenses,
          actualDate: expenses === null ? null : "2026-11-03",
        }),
      ]);
      const result = await service.simulateMonthlyCapacity({
        month: "2026-11",
      });
      expect(result).toMatchObject({
        realizedIncomeCents: incomeCents,
        realizedExpenseCents: expenseCents,
        baselineIncomeCents: null,
        baselineExpenseCents: null,
        baseBalanceCents: null,
        simulatedBalanceCents: null,
        canSimulateStrategy: false,
      });
      const hypothesis = await service.simulateMonthlyCapacity({
        month: "2026-11",
        incomeCents: "12025",
        expenseCents: "11001",
      });
      expect(hypothesis).toMatchObject({
        baseBalanceCents: null,
        simulatedBalanceCents: "1024",
        status: "positive",
        canSimulateStrategy: false,
      });
      expect(repositories.createEntry).not.toHaveBeenCalled();
      expect(repositories.updateEntry).not.toHaveBeenCalled();
    },
  );

  it("keeps net realized expenses at zero when a registered expense is fully refunded", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-18T12:00:00.000Z"));
    const expense = entry({
      id: "11111111-1111-4111-8111-111111111111",
      kind: "EXPENSE",
      expectedAmount: null,
      expectedDate: null,
      actualAmount: "200.00",
      actualDate: "2026-11-03",
    });
    const refund = entry({
      id: "22222222-2222-4222-8222-222222222222",
      kind: "INCOME",
      expectedAmount: null,
      expectedDate: null,
      actualAmount: "200.00",
      actualDate: "2026-11-05",
    });
    repositories.listEntries.mockResolvedValue([expense, refund]);
    repositories.listRelations.mockResolvedValue([
      {
        kind: "REVERSAL",
        entryId: refund.id,
        relatedEntryId: expense.id,
        entryAmount: "200.00",
        relatedDate: "2026-11-03",
      },
    ]);
    await expect(
      service.simulateMonthlyCapacity({ month: "2026-11" }),
    ).resolves.toMatchObject({
      realizedIncomeCents: null,
      realizedExpenseCents: "0",
      baseBalanceCents: null,
      canSimulateStrategy: false,
    });
  });

  it("keeps partial forecasts separate and never exposes future-month realized values", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-18T12:00:00.000Z"));
    repositories.listEntries.mockResolvedValue([
      entry({
        kind: "INCOME",
        expectedAmount: "0.00",
        expectedDate: "2026-11-01",
        actualAmount: null,
        actualDate: null,
      }),
      entry({
        kind: "EXPENSE",
        expectedAmount: null,
        expectedDate: null,
        actualAmount: "200.00",
        actualDate: "2026-11-03",
      }),
      entry({
        kind: "INCOME",
        expectedAmount: null,
        expectedDate: null,
        actualAmount: "300.00",
        actualDate: "2026-12-02",
      }),
    ]);
    await expect(
      service.simulateMonthlyCapacity({ month: "2026-11" }),
    ).resolves.toMatchObject({
      baselineIncomeCents: "0",
      baselineExpenseCents: null,
      baseBalanceCents: null,
      realizedIncomeCents: null,
      realizedExpenseCents: "20000",
    });
    await expect(
      service.simulateMonthlyCapacity({ month: "2026-12" }),
    ).resolves.toMatchObject({
      realizedIncomeCents: null,
      realizedExpenseCents: null,
      baseBalanceCents: null,
    });
  });

  it("keeps a confirmed refund out of actual-only expenses when its base is unavailable", async () => {
    const expenseId = "11111111-1111-4111-8111-111111111111";
    const refundId = "22222222-2222-4222-8222-222222222222";
    repositories.listEntries.mockResolvedValue([
      entry({
        id: expenseId,
        expectedAmount: "100.00",
        expectedDate: "2026-11-10",
        actualAmount: "100.00",
        actualDate: "2026-11-10",
      }),
      entry({
        id: refundId,
        kind: "INCOME",
        expectedAmount: null,
        expectedDate: null,
        actualAmount: "20.00",
        actualDate: "2026-11-15",
      }),
    ]);
    repositories.listRelations.mockResolvedValue([
      {
        kind: "REVERSAL",
        entryId: refundId,
        relatedEntryId: expenseId,
        entryAmount: "20.00",
        relatedDate: "2026-11-10",
      },
    ]);

    const result = await service.getMonthlyOverview("2026-11");

    expect(result.simulationActualOnly).toMatchObject({ expenses: "-20.00" });
    expect(result.summary.realizedExpenses).toBe("80.00");
  });

  it("rejects invalid amounts and historical months for capacity simulation", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-18T12:00:00.000Z"));
    await expect(
      service.simulateMonthlyCapacity({
        month: "2026-12",
        incomeCents: "10010x",
        expenseCents: "0",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      service.simulateMonthlyCapacity({
        month: "2026-12",
        incomeCents: "100",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      service.simulateMonthlyCapacity({
        month: "2026-12",
        incomeCents: "100000000000000",
        expenseCents: "0",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      service.simulateMonthlyCapacity({
        month: "2026-10",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns unknown totals instead of presenting an empty period as zero", async () => {
    repositories.listRecurrences.mockResolvedValue([
      recurringExpense({ active: false, firstDueDate: "2026-11-01" }),
    ]);
    await expect(service.getMonthlyOverview("2026-10")).resolves.toMatchObject({
      summary: {
        expectedIncome: null,
        realizedIncome: null,
        expectedExpenses: null,
        realizedExpenses: null,
        expectedBalance: null,
        recordedBalance: null,
        completeness: "no_data",
      },
      history: {
        months: expect.arrayContaining([
          expect.objectContaining({ month: "2026-10", expectedExpenses: null }),
        ]),
      },
    });
  });

  it("forecasts active recurring expenses when no occurrence has been realized", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-15T12:00:00.000Z"));
    repositories.listRecurrences.mockResolvedValue([recurringExpense()]);
    await expect(service.getMonthlyOverview("2026-10")).resolves.toMatchObject({
      summary: {
        expectedExpenses: "100.00",
        realizedExpenses: null,
        completeness: "recorded_only",
      },
    });
  });

  it("does not apply today's recurrence setup to a past month", async () => {
    repositories.listRecurrences.mockResolvedValue([
      recurringExpense({ firstDueDate: "2019-01-10" }),
    ]);
    await expect(service.getMonthlyOverview("2020-01")).resolves.toMatchObject({
      summary: {
        expectedExpenses: null,
        realizedExpenses: null,
      },
      history: {
        completeness: "recorded_only",
      },
    });
  });

  it("includes recurring income once in the financial overview", async () => {
    const salary = recurringExpense({
      kind: "INCOME",
      description: "Salário",
      category: "Salário",
      amount: "5000.00",
      essential: false,
    });
    repositories.listRecurrences.mockResolvedValue([salary]);
    repositories.listOccurrencesForFinancialPeriod.mockResolvedValue([
      occurrence({
        recurrenceId: salary.id,
        expectedAmount: "5000.00",
        actualAmount: "4800.00",
        actualDate: "2026-10-10",
      }),
    ]);

    const result = await service.getMonthlyOverview("2026-10");
    expect(result.summary).toMatchObject({
      expectedIncome: "5000.00",
      realizedIncome: null,
      expectedExpenses: null,
      realizedExpenses: null,
      recordedBalance: null,
    });
    expect(result).not.toHaveProperty("recurringOccurrences");
  });

  it("formats a negative recorded balance without turning missing income into zero", async () => {
    repositories.listEntries.mockResolvedValue([
      entry({
        kind: "INCOME",
        categoryId: defaultCategory.id,
        expectedAmount: "1.00",
        expectedDate: "2026-10-01",
        actualAmount: "1.00",
        actualDate: "2026-10-01",
      }),
      entry({
        id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
        expectedAmount: "2.00",
        expectedDate: "2026-10-02",
        actualAmount: "2.00",
        actualDate: "2026-10-02",
      }),
    ]);
    await expect(service.getMonthlyOverview("2026-10")).resolves.toMatchObject({
      summary: {
        expectedBalance: "-1.00",
        recordedBalance: "-1.00",
      },
    });
  });

  it("preserves a negative signed amount already present in stored data", async () => {
    repositories.listEntries.mockResolvedValue([
      entry({
        kind: "INCOME",
        categoryId: defaultCategory.id,
        actualAmount: "-0.01",
        actualDate: "2026-10-01",
      }),
    ]);

    await expect(service.getMonthlyOverview("2026-10")).resolves.toMatchObject({
      summary: { realizedIncome: "-0.01" },
    });
  });

  it("excludes confirmed transfers and pending reversals, then offsets linked reversals in the credit month", async () => {
    const ids = {
      expense: "11111111-1111-4111-8111-111111111111",
      transferOut: "22222222-2222-4222-8222-222222222222",
      transferIn: "33333333-3333-4333-8333-333333333333",
      pendingRefund: "44444444-4444-4444-8444-444444444444",
      confirmedRefund: "55555555-5555-4555-8555-555555555555",
    };
    repositories.listEntries.mockResolvedValue([
      entry({
        id: ids.expense,
        actualAmount: "100.00",
        actualDate: "2026-10-10",
      }),
      entry({
        id: ids.transferOut,
        actualAmount: "50.00",
        actualDate: "2026-10-15",
        accountAlias: "Inter",
      }),
      entry({
        id: ids.transferIn,
        kind: "INCOME",
        actualAmount: "50.00",
        actualDate: "2026-10-15",
        accountAlias: "PagBank",
      }),
      entry({
        id: ids.pendingRefund,
        kind: "INCOME",
        actualAmount: "10.00",
        actualDate: "2026-11-20",
        reviewStatus: "REVERSAL_PENDING",
      }),
      entry({
        id: ids.confirmedRefund,
        kind: "INCOME",
        actualAmount: "20.00",
        actualDate: "2026-11-02",
      }),
    ]);
    repositories.listRelations.mockResolvedValue([
      {
        kind: "TRANSFER",
        entryId: ids.transferOut,
        relatedEntryId: ids.transferIn,
        entryAmount: "50.00",
        entryDate: "2026-10-15",
        relatedDate: "2026-10-15",
      },
      {
        kind: "REVERSAL",
        entryId: ids.confirmedRefund,
        relatedEntryId: ids.expense,
        entryAmount: "20.00",
        entryDate: "2026-11-02",
        relatedDate: "2026-10-10",
      },
      {
        kind: "REVERSAL",
        entryId: ids.confirmedRefund,
        relatedEntryId: ids.expense,
        entryAmount: null,
        entryDate: null,
        relatedDate: "2026-10-10",
      },
    ]);

    const result = await service.getMonthlyOverview("2026-11");
    expect(
      result.history.months.find(({ month }) => month === "2026-10"),
    ).toMatchObject({ realizedIncome: null, realizedExpenses: "80.00" });
    expect(result.summary).toMatchObject({
      realizedIncome: null,
      realizedExpenses: null,
    });
    expect(result.reversalReviews).toEqual([
      expect.objectContaining({ entryId: ids.pendingRefund }),
    ]);
  });

  it("suggests only unpaired equal transfers between different known accounts", async () => {
    const rows = [
      entry({
        id: "11111111-1111-4111-8111-111111111111",
        kind: "INCOME",
        actualAmount: "25.00",
        actualDate: "2026-11-12",
        accountAlias: "PagBank",
      }),
      entry({
        id: "22222222-2222-4222-8222-222222222222",
        kind: "EXPENSE",
        actualAmount: "25.00",
        actualDate: "2026-11-11",
        accountAlias: "Inter",
      }),
      entry({
        id: "33333333-3333-4333-8333-333333333333",
        kind: "EXPENSE",
        actualAmount: "25.00",
        actualDate: "2026-11-10",
        accountAlias: "PagBank",
      }),
      entry({
        id: "44444444-4444-4444-8444-444444444444",
        kind: "INCOME",
        actualAmount: "25.00",
        actualDate: "2026-11-10",
        accountAlias: "Citi",
        reviewStatus: "REVERSAL_PENDING",
      }),
      entry({
        id: "55555555-5555-4555-8555-555555555555",
        kind: "EXPENSE",
        actualAmount: "26.00",
        actualDate: "2026-11-10",
        accountAlias: "Inter",
      }),
      entry({
        id: "66666666-6666-4666-8666-666666666666",
        kind: "EXPENSE",
        actualAmount: "25.00",
        actualDate: "2026-11-10",
        accountAlias: null,
      }),
      entry({
        id: "77777777-7777-4777-8777-777777777777",
        kind: "EXPENSE",
        actualAmount: "25.00",
        actualDate: "2026-09-10",
        accountAlias: "Inter",
      }),
      entry({
        id: "88888888-8888-4888-8888-888888888888",
        kind: "EXPENSE",
        actualAmount: "25.00",
        actualDate: null,
        accountAlias: "Inter",
      }),
      entry({
        id: "99999999-9999-4999-8999-999999999999",
        kind: "INCOME",
        actualAmount: null,
        actualDate: "2026-11-10",
        accountAlias: "Inter",
      }),
      entry({
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        kind: "EXPENSE",
        actualAmount: "25.00",
        actualDate: "2026-11-10",
        accountAlias: "Inter",
      }),
      entry({
        id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        kind: "INCOME",
        actualAmount: "25.00",
        actualDate: "2026-11-10",
        accountAlias: "Citi",
      }),
    ];
    repositories.listEntries.mockResolvedValue(rows);
    repositories.listRelations.mockResolvedValue([
      {
        kind: "TRANSFER",
        entryId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        relatedEntryId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      },
    ]);

    const result = await service.getMonthlyOverview("2026-11");

    expect(result.transferCandidates).toEqual([
      expect.objectContaining({
        entryId: "22222222-2222-4222-8222-222222222222",
        relatedEntryId: "11111111-1111-4111-8111-111111111111",
      }),
    ]);
  });

  it("keeps transfer suggestions oriented when the expense appears first", async () => {
    const expenseId = "11111111-1111-4111-8111-111111111111";
    const incomeId = "22222222-2222-4222-8222-222222222222";
    repositories.listEntries.mockResolvedValue([
      entry({
        id: expenseId,
        kind: "EXPENSE",
        actualAmount: "25.00",
        actualDate: "2026-11-12",
        accountAlias: "Inter",
      }),
      entry({
        id: incomeId,
        kind: "INCOME",
        actualAmount: "25.00",
        actualDate: "2026-11-12",
        accountAlias: "PagBank",
      }),
    ]);
    repositories.listRelations.mockResolvedValue([]);

    const result = await service.getMonthlyOverview("2026-11");

    expect(result.transferCandidates).toEqual([
      expect.objectContaining({ entryId: expenseId, relatedEntryId: incomeId }),
    ]);
  });

  it("does not suggest a refund candidate whose remaining amount is insufficient", async () => {
    const expenseId = "11111111-1111-4111-8111-111111111111";
    const refundId = "22222222-2222-4222-8222-222222222222";
    repositories.listEntries.mockResolvedValue([
      entry({
        id: expenseId,
        kind: "EXPENSE",
        description: "Compra Mercado Central",
        actualAmount: "10.00",
        actualDate: "2026-11-01",
      }),
      entry({
        id: refundId,
        kind: "INCOME",
        description: "Reembolso Mercado Central",
        actualAmount: "15.00",
        actualDate: "2026-11-10",
        reviewStatus: "REVERSAL_PENDING",
      }),
      entry({
        id: "33333333-3333-4333-8333-333333333333",
        kind: "INCOME",
        description: "Reembolso Mercado Central",
        actualAmount: null,
        actualDate: "2026-11-11",
        reviewStatus: "REVERSAL_PENDING",
      }),
    ]);
    repositories.listRelations.mockResolvedValue([]);

    const result = await service.getMonthlyOverview("2026-11");

    expect(result.reversalReviews[0]).toMatchObject({
      entryId: refundId,
      candidates: [],
      expenses: [expect.objectContaining({ entryId: expenseId })],
    });
    expect(result.reversalReviews[1]).toMatchObject({
      actualAmount: null,
      candidates: [expect.objectContaining({ entryId: expenseId })],
    });
  });

  it("returns the saved close state alongside the live monthly overview", async () => {
    const savedClose = {
      status: "needs_review",
      closedAt: "2026-11-01T12:00:00.000Z",
      totals: {
        expectedIncome: "100.00",
        realizedIncome: "90.00",
        expectedExpenses: null,
        realizedExpenses: null,
        expectedBalance: null,
        recordedBalance: null,
      },
    };
    repositories.getCurrentClose.mockResolvedValue(savedClose);
    await expect(service.getMonthlyOverview("2026-10")).resolves.toMatchObject({
      close: savedClose,
      summary: { completeness: "no_data" },
    });
    expect(repositories.getCurrentClose).toHaveBeenCalledWith("2026-10");
  });

  it("closes an elapsed month from its current summary and rejects future months", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-18T12:00:00.000Z"));
    const recurrence = recurringExpense();
    repositories.listRecurrences.mockResolvedValue([recurrence]);
    repositories.listOccurrencesForFinancialPeriod.mockResolvedValue([
      occurrence({
        recurrenceId: recurrence.id,
        expectedAmount: "100.00",
        actualAmount: "110.00",
        actualDate: "2026-10-12",
      }),
    ]);
    const result = await service.closeMonth({ month: "2026-10" });
    expect(result).toMatchObject({
      month: "2026-10",
      close: {
        status: "closed",
        totals: {
          expectedIncome: null,
          realizedIncome: null,
          expectedExpenses: "100.00",
          realizedExpenses: null,
          expectedBalance: null,
          recordedBalance: null,
        },
      },
    });
    expect(repositories.saveMonthClose).toHaveBeenCalledWith(
      "2026-10",
      expect.any(Function),
    );
    await expect(
      service.closeMonth({ month: "2026-12" }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      service.closeMonth({ month: "2026-13" }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(service.closeMonth({ month: "bad" })).rejects.toMatchObject({
      statusCode: 400,
      message: "Informe um mês válido para fechar.",
    });
  });

  it("validates malformed, out-of-range, and impossible reporting months", async () => {
    for (const month of [null, "2026-1", "1899-01", "9999-01", "2026-13"]) {
      await expect(service.getMonthlyOverview(month)).rejects.toMatchObject({
        statusCode: 400,
      });
    }
  });
});

import { afterEach, expect, it, vi } from "vitest";

const stores = vi.hoisted(() => ({
  entries: vi.fn(),
  recurrences: vi.fn(),
  occurrences: vi.fn(),
  relations: vi.fn(),
}));
vi.mock("@/backend/repositories/financial.repository", () => ({
  financialRepository: { listEntries: stores.entries },
}));
vi.mock("@/backend/repositories/financial-recurrences.repository", () => ({
  financialRecurrencesRepository: {
    listRecurrences: stores.recurrences,
    listOccurrencesForMonth: stores.occurrences,
  },
}));
vi.mock("@/backend/repositories/financial-entry-relations.repository", () => ({
  financialEntryRelationsRepository: { listForEntries: stores.relations },
}));

import { getFinancialBills } from "@/backend/services/financial-bills.service";

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

function entry(
  id: string,
  expectedDate: string | null,
  options: Record<string, unknown> = {},
) {
  return {
    id,
    kind: "EXPENSE",
    description: id,
    expectedDate,
    recurrenceId: null,
    expectedAmount: "9.90",
    actualDate: null,
    actualAmount: null,
    ...options,
  };
}

function recurrence(
  id: string,
  firstDueDate: string,
  options: Record<string, unknown> = {},
) {
  return {
    id,
    active: true,
    kind: "EXPENSE",
    firstDueDate,
    amount: "20.00",
    description: id,
    frequency: "MONTHLY",
    ...options,
  };
}

function occurrence(
  recurrenceId: string,
  dueDate: string,
  options: Record<string, unknown> = {},
) {
  return {
    recurrenceId,
    dueDate,
    expectedAmount: null,
    actualAmount: null,
    actualDate: null,
    realizedAt: null,
    ...options,
  };
}

it("uses São Paulo dates through the seventh day and returns only unpaid expenses without duplicate occurrences", async () => {
  const today = "2026-12-31";
  stores.entries.mockResolvedValue([
    entry("Atraso", "2026-12-29", { expectedAmount: null }),
    entry("Hoje", today),
    entry("Fim do período", "2027-01-07"),
    entry("Dia oito", "2027-01-08"),
    entry("Antes do intervalo", "2025-12-30"),
    entry("Sem data", null, { recurrenceId: "linked" }),
    entry("Fora: receita", today, { kind: "INCOME" }),
    entry("Transferência", today),
    entry("Pago", today, { actualAmount: "9.90" }),
    entry("Pago com data", today, { actualDate: today }),
    entry("Vinculado", "2027-01-03", { recurrenceId: "linked" }),
    entry("Vinculado pago", "2027-01-02", {
      recurrenceId: "paid",
      actualAmount: "10.00",
    }),
    entry("Duplicado do pago", "2027-01-02", { recurrenceId: "paid" }),
    entry("Baixado na recorrência", "2027-01-04", { recurrenceId: "realized" }),
    entry("Baixa antiga", "2026-12-15", { recurrenceId: "old" }),
    entry("Planejado hoje", today, { recurrenceId: "rec-today" }),
  ]);
  stores.recurrences.mockResolvedValue([
    recurrence("linked", "2027-01-03"),
    recurrence("paid", "2027-01-02"),
    recurrence("realized", "2027-01-04"),
    recurrence("rec-today", today),
    recurrence("Rascunho da semana", "2026-12-30", { frequency: "WEEKLY" }),
    recurrence("Prevista anual", "2027-01-05", { frequency: "YEARLY" }),
    recurrence("Inativa", today, { active: false }),
    recurrence("Receita recorrente", today, { kind: "INCOME" }),
    recurrence("Registro por data", "2027-01-01"),
    recurrence("Registro por valor", "2027-01-06"),
    recurrence("Prevista com valor salvo", "2027-01-05"),
  ]);
  stores.occurrences.mockResolvedValue([
    occurrence("realized", "2027-01-04", {
      realizedAt: new Date("2027-01-03"),
    }),
    occurrence("old", "2026-12-15", { realizedAt: new Date("2026-12-16") }),
    occurrence("Registro por data", "2027-01-01", { actualDate: "2027-01-01" }),
    occurrence("Registro por valor", "2027-01-06", { actualAmount: "1.00" }),
    occurrence("Prevista com valor salvo", "2027-01-05", {
      expectedAmount: "34.50",
    }),
  ]);
  stores.relations.mockResolvedValue([
    { kind: "TRANSFER", entryId: "Origem", relatedEntryId: "Transferência" },
    { kind: "REVERSAL", entryId: "Outra", relatedEntryId: "Hoje" },
  ]);
  const bills = await getFinancialBills(new Date("2027-01-01T02:00:00Z"));
  expect(stores.entries).toHaveBeenCalledWith("2026-01-01", "2027-01-07");
  expect(stores.occurrences).toHaveBeenCalledWith("2026-01-01", "2027-01-07");
  expect(bills).toMatchObject({
    overdueSince: "2026-01-01",
    through: "2027-01-07",
    overdue: [{ id: "Atraso", amount: null }],
  });
  expect(bills.upcoming.map((bill) => bill.id)).toEqual([
    "Hoje",
    "Planejado hoje",
    "Vinculado",
    "Prevista anual",
    "Prevista com valor salvo",
    "Rascunho da semana",
    "Fim do período",
  ]);
  expect(bills.upcoming.find((bill) => bill.id === "Vinculado")?.source).toBe(
    "entry",
  );
  expect(
    bills.upcoming.find((bill) => bill.id === "Prevista com valor salvo")
      ?.amount,
  ).toBe("34.50");
  expect(
    bills.upcoming.find((bill) => bill.id === "Prevista anual")?.amount,
  ).toBe("20.00");
});

it("keeps equal descriptions distinguishable and ordered by stable id", async () => {
  stores.entries.mockResolvedValue([
    entry("b", "2026-10-04", { description: "Mercado" }),
    entry("a", "2026-10-04", { description: "Mercado" }),
  ]);
  stores.recurrences.mockResolvedValue([]);
  stores.occurrences.mockResolvedValue([]);
  stores.relations.mockResolvedValue([]);
  const bills = await getFinancialBills(new Date("2026-10-05T13:00:00Z"));
  expect(bills.overdue.map((bill) => bill.id)).toEqual(["a", "b"]);
});

it("uses the current clock when no date is passed and leaves empty groups explicit", async () => {
  vi.setSystemTime(new Date("2026-05-05T13:00:00Z"));
  for (const method of Object.values(stores)) method.mockResolvedValue([]);
  expect(await getFinancialBills()).toEqual({
    overdue: [],
    upcoming: [],
    overdueSince: "2025-06-01",
    through: "2026-05-12",
  });
});

import { financialEntryRelationsRepository } from "@/backend/repositories/financial-entry-relations.repository";
import { financialRecurrencesRepository } from "@/backend/repositories/financial-recurrences.repository";
import { financialRepository } from "@/backend/repositories/financial.repository";
import { getFinancialRecurrenceDates } from "@/backend/services/financial-recurrence-schedule";
import type { FinancialBill, FinancialBills } from "@/lib/financial-bills";

const localDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function dateOnly(date: Date) {
  return date.toISOString().slice(0, 10);
}

export async function getFinancialBills(
  now = new Date(),
): Promise<FinancialBills> {
  const today = localDateFormatter.format(now);
  const [year, month, day] = today.split("-").map(Number);
  const through = dateOnly(new Date(Date.UTC(year, month - 1, day + 7)));
  const overdueSince = dateOnly(new Date(Date.UTC(year, month - 12, 1)));
  const [entries, recurrences, saved] = await Promise.all([
    financialRepository.listEntries(overdueSince, through),
    financialRecurrencesRepository.listRecurrences(),
    financialRecurrencesRepository.listOccurrencesForMonth(
      overdueSince,
      through,
    ),
  ]);
  const expenses = entries.filter((entry) => entry.kind === "EXPENSE");
  const relations = await financialEntryRelationsRepository.listForEntries(
    expenses.map((entry) => entry.id),
  );
  const transfers = new Set(
    relations
      .filter((relation) => relation.kind === "TRANSFER")
      .flatMap((relation) => [relation.entryId, relation.relatedEntryId]),
  );
  const explicitDates = new Set<string>();
  const confirmed = new Set<string>();
  const bills: FinancialBill[] = [];
  const recurrenceKeyByEntry = new Map<string, string>();

  for (const entry of expenses) {
    const due = entry.expectedDate;
    if (entry.recurrenceId) {
      const linkedDate = due ?? entry.actualDate;
      if (linkedDate) {
        const key = `${entry.recurrenceId}:${linkedDate}`;
        explicitDates.add(key);
        recurrenceKeyByEntry.set(entry.id, key);
      }
    }
    if (
      transfers.has(entry.id) ||
      entry.actualAmount !== null ||
      entry.actualDate !== null
    ) {
      const key = recurrenceKeyByEntry.get(entry.id);
      if (key) confirmed.add(key);
      continue;
    }
    if (!due || due < overdueSince || due > through) continue;
    bills.push({
      id: entry.id,
      source: "entry",
      description: entry.description,
      dueDate: due,
      amount: entry.expectedAmount,
    });
  }

  const realized = new Set<string>();
  const savedAmounts = new Map<string, string | null>();
  for (const occurrence of saved) {
    const key = `${occurrence.recurrenceId}:${occurrence.dueDate}`;
    if (
      occurrence.realizedAt ||
      occurrence.actualAmount !== null ||
      occurrence.actualDate
    ) {
      realized.add(key);
    }
    savedAmounts.set(key, occurrence.expectedAmount);
  }

  const unpaidEntries = bills.filter((bill) => {
    const key = recurrenceKeyByEntry.get(bill.id);
    return !key || (!realized.has(key) && !confirmed.has(key));
  });
  const coveredMonths = new Set([today.slice(0, 7), through.slice(0, 7)]);
  for (const recurrence of recurrences) {
    if (!recurrence.active || recurrence.kind !== "EXPENSE") continue;
    for (const coveredMonth of coveredMonths) {
      const [dueYear, dueMonth] = coveredMonth.split("-").map(Number);
      for (const due of getFinancialRecurrenceDates(
        recurrence.firstDueDate,
        recurrence.frequency,
        dueYear,
        dueMonth - 1,
      )) {
        const key = `${recurrence.id}:${due}`;
        // Projeções passadas não são dívidas confirmadas.
        if (
          due < today ||
          due > through ||
          explicitDates.has(key) ||
          realized.has(key)
        ) {
          continue;
        }
        unpaidEntries.push({
          id: recurrence.id,
          source: "recurrence",
          description: recurrence.description,
          dueDate: due,
          amount: savedAmounts.get(key) ?? recurrence.amount,
        });
      }
    }
  }

  const ordered = unpaidEntries.sort(
    (left, right) =>
      left.dueDate.localeCompare(right.dueDate) ||
      left.description.localeCompare(right.description, "pt-BR") ||
      left.id.localeCompare(right.id),
  );
  return {
    overdue: ordered.filter((bill) => bill.dueDate < today),
    upcoming: ordered.filter((bill) => bill.dueDate >= today),
    overdueSince,
    through,
  };
}

import { z } from "zod";
import { financialRepository } from "@/backend/repositories/financial.repository";
import type { FinancialEntrySearchResponse } from "@/lib/financial-entry-search";

const localMonth = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const dateOnly = (value: Date) => value.toISOString().slice(0, 10);
const perPage = 20;
const maximumPage = 500;

export const financialEntrySearchSchema = z.object({
  term: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .regex(/[\p{L}\p{N}]/u),
  categoryId: z.uuid().optional(),
  amount: z
    .string()
    .regex(/^\d{1,12}\.\d{2}$/)
    .optional(),
  page: z.number().int().min(1).max(maximumPage),
});

export async function searchFinancialEntries(
  input: z.infer<typeof financialEntrySearchSchema>,
  now = new Date(),
): Promise<FinancialEntrySearchResponse> {
  const [year, month] = localMonth.format(now).split("-").map(Number);
  const start = dateOnly(new Date(Date.UTC(year, month - 12, 1)));
  const end = dateOnly(new Date(Date.UTC(year, month, 0)));
  const matches = await financialRepository.searchEntries({
    start,
    end,
    term: input.term
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLocaleLowerCase("pt-BR"),
    categoryId: input.categoryId,
    amount: input.amount,
    offset: (input.page - 1) * perPage,
    limit: perPage + 1,
  });
  return {
    start,
    end,
    matches: matches.slice(0, perPage),
    hasMore: matches.length > perPage && input.page < maximumPage,
  };
}

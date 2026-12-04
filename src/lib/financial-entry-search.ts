export const financialEntrySearchPath = "/api/financial-entries/search";

export type FinancialEntrySearchFilters = {
  term: string;
  categoryId?: string;
  amount?: string;
  page: number;
};

export type FinancialEntrySearchResult = {
  id: string;
  description: string;
  date: string;
  amount: string | null;
  category: string;
  basis: "actual" | "expected";
};

export type FinancialEntrySearchResponse = {
  start: string;
  end: string;
  matches: FinancialEntrySearchResult[];
  hasMore: boolean;
};

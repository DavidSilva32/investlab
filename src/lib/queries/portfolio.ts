import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-keys";
import type { MonthlyPortfolioReview } from "@/backend/services/monthly-portfolio-review";

export function usePortfolioOverview<T>(
  fallback = "Não foi possível carregar a carteira.",
  owner?: string,
) {
  return useQuery({
    queryKey: owner
      ? [...queryKeys.portfolio.overview(), { owner }]
      : queryKeys.portfolio.overview(),
    queryFn: ({ signal }) =>
      apiRequest<T>(
        "/api/portfolio",
        owner
          ? { signal, headers: { "x-portfolio-expected-owner": owner } }
          : undefined,
        fallback,
      ),
  });
}

export function usePortfolioProventos<T>() {
  return useQuery({
    queryKey: queryKeys.portfolio.proventos(),
    queryFn: () =>
      apiRequest<T>(
        "/api/proventos",
        undefined,
        "Não foi possível consultar os proventos.",
      ),
  });
}

export function usePortfolioObjectives<T>() {
  return useQuery({
    queryKey: queryKeys.portfolio.objectives(),
    queryFn: () =>
      apiRequest<T>(
        "/api/portfolio/objectives",
        undefined,
        "Não foi possível carregar os objetivos.",
      ),
  });
}

export function usePortfolioAllocation<T>(enabled = true) {
  return useQuery({
    queryKey: queryKeys.portfolio.allocation(),
    queryFn: () =>
      apiRequest<T>(
        "/api/portfolio/allocation",
        undefined,
        "Não foi possível carregar a alocação.",
      ),
    enabled,
  });
}

export function useMonthlyPortfolioReview(
  period: string | null,
  enabled = true,
) {
  const search = period ? `?period=${encodeURIComponent(period)}` : "";
  return useQuery({
    queryKey: queryKeys.portfolio.monthlyReview(period),
    queryFn: () =>
      apiRequest<MonthlyPortfolioReview>(
        `/api/portfolio/monthly-review${search}`,
        undefined,
        "Não foi possível carregar os fechamentos da carteira.",
      ),
    enabled,
  });
}

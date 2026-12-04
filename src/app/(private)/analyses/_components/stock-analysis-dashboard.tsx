"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import {
  BookOpen,
  ChevronDown,
  Search,
  RefreshCw,
  Clock3,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
} from "lucide-react";
import { toast } from "sonner";
import { ApiError, apiRequest, apiRequestWithResponse } from "@/lib/api-client";
import { queryKeys } from "@/lib/query-keys";
import { getLearningClassHref } from "@/lib/asset-class-learning";
import { AssetLogo } from "@/components/asset-logo";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { AnalysisSkeleton } from "./analysis-skeleton";
import { AnalysisStockSearch } from "./analysis-stock-search";
import { FundamentalsEvolution } from "./fundamentals-evolution";
import { FundamentalsGrid } from "./fundamentals-grid";
import { PriceHistoryChart } from "./price-history-chart";
import { StockAnalysisReading } from "./stock-analysis-reading";
import { FundamentalIndicatorCard } from "./fundamental-indicator-card";
import { evaluateStockCriteria } from "@/lib/stock-criteria-evaluation";
import { useStockCriteriaPreferences } from "@/lib/stock-criteria-preferences";
import { classifyCvmSector } from "@/lib/cvm-sector-classification";
import {
  annualAnalysisPeriods,
  type AnalysisPeriod,
  type StockAnalysis,
} from "./stock-analysis-types";

type TickerOption = { ticker: string; name: string; logoUrl?: string | null };
type CvmSnapshot = Pick<
  StockAnalysis,
  | "ticker"
  | "cnpj"
  | "fundamentals"
  | "indicators"
  | "fundamentalsFetchedAt"
  | "fundamentalsIsStale"
  | "fundamentalsRefresh"
>;

function fundamentalsEndpoint(ticker: string) {
  return `/api/analyses/stocks/${encodeURIComponent(ticker)}/fundamentals/refresh`;
}

function cvmQueryKey(ticker: string, cnpj: string | null) {
  return [...queryKeys.analyses.stock(ticker), "cvm", cnpj] as const;
}
const recentTickersKey = "investlab:analyses:recent-tickers";
const recentTickersUpdatedEvent = "investlab:analyses:recent-tickers-updated";
const recentTickerLimit = 5;
const emptyRecentTickers: TickerOption[] = [];
let recentTickersSnapshot: TickerOption[] | null = null;
let recentTickersStorageValue: string | null | undefined;

function readRecentTickers(): TickerOption[] {
  try {
    const stored: unknown = JSON.parse(
      window.localStorage.getItem(recentTickersKey) ?? "[]",
    );
    if (!Array.isArray(stored)) return [];
    return stored
      .filter(
        (item): item is TickerOption =>
          typeof item === "object" &&
          item !== null &&
          "ticker" in item &&
          typeof item.ticker === "string" &&
          /^[A-Z]{4}[0-9]{1,2}$/.test(item.ticker) &&
          "name" in item &&
          typeof item.name === "string",
      )
      .slice(0, recentTickerLimit);
  } catch {
    return [];
  }
}

function saveRecentTicker(option: TickerOption) {
  try {
    const recent = [
      option,
      ...readRecentTickers().filter((item) => item.ticker !== option.ticker),
    ].slice(0, recentTickerLimit);
    window.localStorage.setItem(recentTickersKey, JSON.stringify(recent));
    recentTickersStorageValue = JSON.stringify(recent);
    recentTickersSnapshot = recent;
    window.dispatchEvent(new Event(recentTickersUpdatedEvent));
  } catch {
    // Recent tickers are a convenience and must not interrupt an analysis.
  }
}

function subscribeToRecentTickers(onStoreChange: () => void) {
  const refresh = () => {
    recentTickersStorageValue = window.localStorage.getItem(recentTickersKey);
    recentTickersSnapshot = readRecentTickers();
    onStoreChange();
  };
  window.addEventListener(recentTickersUpdatedEvent, refresh);
  window.addEventListener("storage", refresh);
  return () => {
    window.removeEventListener(recentTickersUpdatedEvent, refresh);
    window.removeEventListener("storage", refresh);
  };
}

function getRecentTickersSnapshot() {
  try {
    const storageValue = window.localStorage.getItem(recentTickersKey);
    if (storageValue !== recentTickersStorageValue) {
      recentTickersStorageValue = storageValue;
      recentTickersSnapshot = readRecentTickers();
    }
  } catch {
    recentTickersStorageValue = null;
    recentTickersSnapshot = emptyRecentTickers;
  }
  recentTickersSnapshot ??= readRecentTickers();
  return recentTickersSnapshot;
}
const money = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});
const pricePercent = new Intl.NumberFormat("pt-BR", {
  style: "percent",
  signDisplay: "exceptZero",
  maximumFractionDigits: 2,
});
const historyIntervals = [
  { days: 30, label: "1 mês" },
  { days: 90, label: "3 meses" },
  { days: 180, label: "6 meses" },
  { days: 365, label: "1 ano" },
  { days: 1825, label: "5 anos" },
];
const marketClosureToleranceDays = 7;

function secondsUntilRetry(seconds: number, startedAt: number, now: number) {
  return Number.isFinite(seconds) && seconds > 0 && startedAt > 0
    ? Math.max(0, Math.ceil(seconds - (now - startedAt) / 1000))
    : 0;
}

function formatAnalysisWait(seconds: number) {
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.ceil(minutes / 60)} h`;
}

function retryAfterSeconds(value: string | null) {
  if (!value) return 0;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
  const retryAt = Date.parse(value);
  return Number.isNaN(retryAt)
    ? 0
    : Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
}

function hasPeriodValues(period: AnalysisPeriod) {
  return [period.revenue, period.netIncome, period.equity].some(
    (value) =>
      value !== null && value.trim() !== "" && Number.isFinite(Number(value)),
  );
}

function periodStart(latestDate: string, days: number) {
  const start = new Date(`${latestDate}T00:00:00Z`);
  const years = days === 365 ? 1 : days === 1825 ? 5 : null;
  if (years) {
    const targetYear = start.getUTCFullYear() - years;
    const month = start.getUTCMonth();
    const lastDay = new Date(Date.UTC(targetYear, month + 1, 0)).getUTCDate();
    start.setUTCFullYear(
      targetYear,
      month,
      Math.min(start.getUTCDate(), lastDay),
    );
  } else {
    start.setUTCDate(start.getUTCDate() - days);
  }
  return start;
}

function hasPeriodCoverage(history: StockAnalysis["history"], days: number) {
  if (history.length < 2) return false;
  const oldest = new Date(`${history[0].date}T00:00:00Z`).getTime();
  const coverageDeadline = periodStart(history.at(-1)!.date, days);
  coverageDeadline.setUTCDate(
    coverageDeadline.getUTCDate() + marketClosureToleranceDays,
  );
  return oldest <= coverageDeadline.getTime();
}

export function StockAnalysisDashboard({
  initialTicker = "",
}: {
  initialTicker?: string;
}) {
  const recentTickers = useSyncExternalStore(
    subscribeToRecentTickers,
    getRecentTickersSnapshot,
    () => emptyRecentTickers,
  );
  const [selectedTicker, setSelectedTicker] = useState(initialTicker);
  const [refreshRequestErrorTicker, setRefreshRequestErrorTicker] = useState<
    string | null
  >(null);
  const [notifiedTicker, setNotifiedTicker] = useState<string | null>(null);
  const pendingNotification = useRef<string | null>(null);
  const fundamentalsRefreshRequests = useRef(new Set<string>());
  const [clockNow, setClockNow] = useState(() => Date.now());
  const automaticHistoryRetries = useRef(new Set<string>());
  const automaticHistoryRetryTimer = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);
  const fundamentalsPoll = useRef({
    ticker: "",
    dataUpdatedAt: 0,
    intervalMs: 2_000,
  });
  const [days, setDays] = useState<number | null>(null);
  const analysisQuery = useQuery({
    queryKey: queryKeys.analyses.stock(selectedTicker.toUpperCase()),
    enabled: Boolean(selectedTicker),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    retryOnMount: false,
    queryFn: async () => {
      const { data } = await apiRequestWithResponse<StockAnalysis>(
        `/api/analyses/stocks/${encodeURIComponent(selectedTicker)}`,
        undefined,
        "Não foi possível consultar a ação agora. Tente novamente em instantes.",
      );
      return data;
    },
    refetchInterval: (query) => {
      const current = query.state.data;
      if (
        current?.marketRateLimited ||
        current?.fundamentalsRefresh?.status !== "running"
      ) {
        fundamentalsPoll.current = {
          ticker: "",
          dataUpdatedAt: 0,
          intervalMs: 2_000,
        };
        return false;
      }
      const ticker = current.ticker.toUpperCase();
      if (fundamentalsPoll.current.ticker !== ticker) {
        fundamentalsPoll.current = {
          ticker,
          dataUpdatedAt: query.state.dataUpdatedAt,
          intervalMs: 2_000,
        };
      } else if (
        fundamentalsPoll.current.dataUpdatedAt !== query.state.dataUpdatedAt
      ) {
        fundamentalsPoll.current = {
          ticker,
          dataUpdatedAt: query.state.dataUpdatedAt,
          intervalMs: Math.min(
            fundamentalsPoll.current.intervalMs * 1.5,
            15_000,
          ),
        };
      }
      return fundamentalsPoll.current.intervalMs;
    },
  });
  const refetchAnalysis = analysisQuery.refetch;
  const queryClient = useQueryClient();
  const analysisTicker = selectedTicker.toUpperCase();
  const limitedCnpj = analysisQuery.data?.marketRateLimited
    ? analysisQuery.data.cnpj
    : null;
  const cvmQuery = useQuery({
    queryKey: cvmQueryKey(analysisTicker, limitedCnpj),
    enabled: Boolean(
      analysisTicker &&
      limitedCnpj &&
      analysisQuery.data?.fundamentalsRefresh &&
      analysisQuery.data.fundamentalsRefresh.status !== "completed",
    ),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    queryFn: ({ signal }) =>
      apiRequest<CvmSnapshot>(
        fundamentalsEndpoint(analysisTicker),
        { signal },
        "Não foi possível consultar os balanços da CVM.",
      ),
    refetchInterval: ({ state }) =>
      state.data?.fundamentalsRefresh?.status === "running" && !state.error
        ? 3_000
        : false,
  });
  const refetchCvm = cvmQuery.refetch;
  useEffect(() => {
    const timer = window.setTimeout(() => setClockNow(Date.now()), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const stockCriteriaPreferences = useStockCriteriaPreferences();
  const historyRetryQuery = useQuery({
    queryKey: queryKeys.analyses.stockHistory(selectedTicker.toUpperCase()),
    enabled: false,
    staleTime: 5 * 60 * 1000,
    retry: false,
    queryFn: () =>
      apiRequest<
        Pick<
          StockAnalysis,
          "ticker" | "history" | "historyStatus" | "historyFailure"
        >
      >(
        `/api/analyses/stocks/${encodeURIComponent(selectedTicker)}/history`,
        undefined,
        "Não foi possível atualizar o histórico agora.",
      ),
  });
  const refetchHistory = historyRetryQuery.refetch;
  useEffect(() => {
    const currentAnalysis = analysisQuery.data;
    const ticker = selectedTicker.toUpperCase();
    if (
      !currentAnalysis ||
      currentAnalysis.ticker.toUpperCase() !== ticker ||
      currentAnalysis.historyStatus !== "empty" ||
      currentAnalysis.history.length > 0
    )
      return;
    void refetchHistory();
  }, [analysisQuery.data, refetchHistory, selectedTicker]);
  const marketAnalysis = selectedTicker ? (analysisQuery.data ?? null) : null;
  const cvmSnapshot = cvmQuery.data;
  const analysis = useMemo(
    () =>
      marketAnalysis?.marketRateLimited &&
      cvmSnapshot?.ticker === analysisTicker &&
      cvmSnapshot.cnpj === marketAnalysis.cnpj
        ? {
            ...marketAnalysis,
            fundamentals: cvmSnapshot.fundamentals,
            indicators: [
              ...marketAnalysis.indicators.filter(
                ({ key }) => key === "pe" || key === "pb",
              ),
              ...cvmSnapshot.indicators,
            ],
            fundamentalsFetchedAt: cvmSnapshot.fundamentalsFetchedAt,
            fundamentalsIsStale: cvmSnapshot.fundamentalsIsStale,
            fundamentalsRefresh: cvmSnapshot.fundamentalsRefresh,
          }
        : marketAnalysis,
    [analysisTicker, cvmSnapshot, marketAnalysis],
  );
  const error =
    !analysis && analysisQuery.error instanceof Error
      ? analysisQuery.error.message
      : null;
  const showErrorInline = notifiedTicker !== selectedTicker;
  const loading = Boolean(selectedTicker) && analysisQuery.isPending;
  const retryAfter =
    analysisQuery.error instanceof ApiError &&
    analysisQuery.error.status === 429
      ? retryAfterSeconds(analysisQuery.error.retryAfter)
      : 0;
  const retryStartedAt = analysisQuery.errorUpdatedAt;
  const retryRemaining = secondsUntilRetry(
    retryAfter,
    retryStartedAt,
    clockNow,
  );
  const marketRetryAfter = analysis?.marketRateLimited
    ? (analysis.historyFailure?.retryAfterSeconds ?? 0)
    : 0;
  const marketRetryRemaining = secondsUntilRetry(
    marketRetryAfter,
    analysisQuery.dataUpdatedAt,
    clockNow,
  );
  const fundamentalsRetryAfter = analysis?.fundamentalsRefresh?.retryAfter
    ? Math.max(
        0,
        Math.ceil(
          (Date.parse(analysis.fundamentalsRefresh.retryAfter) - clockNow) /
            1000,
        ),
      )
    : 0;
  const fundamentalsFetchedAtLabel =
    analysis?.fundamentalsFetchedAt &&
    Number.isFinite(Date.parse(analysis.fundamentalsFetchedAt))
      ? new Intl.DateTimeFormat("pt-BR", {
          dateStyle: "short",
          timeZone: "UTC",
        }).format(new Date(analysis.fundamentalsFetchedAt))
      : null;
  const fundamentalsRefreshFailed =
    analysis?.fundamentalsRefresh?.status === "failed" ||
    refreshRequestErrorTicker === analysis?.ticker.toUpperCase() ||
    cvmQuery.isError;
  const historyFailure =
    historyRetryQuery.data?.historyFailure ?? analysis?.historyFailure;
  const historyRetryHttpError =
    historyRetryQuery.error instanceof ApiError &&
    historyRetryQuery.error.status === 429
      ? historyRetryQuery.error
      : null;
  const historyRetryAfter = historyRetryHttpError
    ? retryAfterSeconds(historyRetryHttpError.retryAfter)
    : historyFailure?.reason === "rate_limited"
      ? (historyFailure.retryAfterSeconds ?? 0)
      : 0;
  const historyRetryStartedAt = historyRetryHttpError
    ? historyRetryQuery.errorUpdatedAt
    : historyRetryQuery.data
      ? historyRetryQuery.dataUpdatedAt
      : analysisQuery.dataUpdatedAt;
  const historyRetryRemaining = secondsUntilRetry(
    historyRetryAfter,
    historyRetryStartedAt,
    clockNow,
  );

  const load = useCallback(
    (ticker: string) => {
      if (
        ticker === selectedTicker &&
        (retryRemaining > 0 || marketRetryRemaining > 0)
      )
        return;
      toast.loading(`Consultando dados de ${ticker}...`, {
        id: "stock-analysis-load",
      });
      pendingNotification.current = ticker;
      setSelectedTicker(ticker);
      setNotifiedTicker(ticker);
      if (ticker === selectedTicker) void analysisQuery.refetch();
    },
    [analysisQuery, marketRetryRemaining, retryRemaining, selectedTicker],
  );

  const requestFundamentalsRefresh = useCallback(
    async (ticker: string) => {
      const normalizedTicker = ticker.toUpperCase();
      setRefreshRequestErrorTicker(null);
      try {
        await apiRequest(
          fundamentalsEndpoint(normalizedTicker),
          { method: "POST" },
          "Não foi possível iniciar a atualização dos fundamentos.",
        );
        if (limitedCnpj) {
          await queryClient.cancelQueries({
            queryKey: cvmQueryKey(normalizedTicker, limitedCnpj),
            exact: true,
          });
          await refetchCvm();
        } else {
          await refetchAnalysis();
        }
      } catch {
        setRefreshRequestErrorTicker(normalizedTicker);
      }
    },
    [limitedCnpj, queryClient, refetchAnalysis, refetchCvm],
  );

  useEffect(() => {
    const current = analysisQuery.data;
    const ticker = selectedTicker.toUpperCase();
    if (
      !current ||
      (current.marketRateLimited && !current.cnpj) ||
      current.ticker.toUpperCase() !== ticker ||
      (current.marketRateLimited && !current.cnpj) ||
      current.fundamentalsRefresh?.status !== "idle" ||
      fundamentalsRefreshRequests.current.has(ticker)
    )
      return;
    fundamentalsRefreshRequests.current.add(ticker);
    void requestFundamentalsRefresh(ticker);
  }, [analysisQuery.data, requestFundamentalsRefresh, selectedTicker]);

  useEffect(() => {
    const queryError = analysisQuery.error;
    if (!queryError) return;
    if (pendingNotification.current === selectedTicker) {
      toast.error(queryError.message, { id: "stock-analysis-load" });
      pendingNotification.current = null;
    }
  }, [analysisQuery.error, analysisQuery.errorUpdatedAt, selectedTicker]);

  useEffect(() => {
    if (
      (!retryAfter || !retryStartedAt) &&
      (!historyRetryAfter || !historyRetryStartedAt) &&
      !marketRetryAfter &&
      !analysis?.fundamentalsRefresh?.retryAfter
    )
      return;
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [
    retryAfter,
    retryStartedAt,
    historyRetryAfter,
    historyRetryStartedAt,
    marketRetryAfter,
    analysis?.fundamentalsRefresh?.retryAfter,
  ]);

  useEffect(() => {
    const currentHistory = historyRetryQuery.data;
    const ticker = selectedTicker.toUpperCase();
    const historyError = historyRetryQuery.error;
    const analysisHistory =
      analysisQuery.data?.ticker.toUpperCase() === ticker
        ? analysisQuery.data
        : undefined;
    const failure =
      currentHistory?.historyFailure ??
      analysisHistory?.historyFailure ??
      (historyError instanceof ApiError &&
      (historyError.status === 429 || historyError.status >= 500)
        ? {
            reason:
              historyError.status === 429
                ? ("rate_limited" as const)
                : ("provider_error" as const),
            retryAfterSeconds: retryAfterSeconds(historyError.retryAfter),
          }
        : undefined);
    if (
      !ticker ||
      analysisHistory?.marketRateLimited ||
      (currentHistory?.ticker ?? analysisHistory?.ticker)?.toUpperCase() !==
        ticker ||
      !failure ||
      (currentHistory?.historyStatus !== "unavailable" &&
        analysisHistory?.historyStatus !== "unavailable" &&
        !historyError) ||
      automaticHistoryRetries.current.has(ticker)
    )
      return;

    const retryDelayMs =
      failure.reason === "timeout" || failure.reason === "provider_error"
        ? 1_000
        : failure.reason === "rate_limited" &&
            Number.isFinite(failure.retryAfterSeconds) &&
            failure.retryAfterSeconds! <= 300
          ? Math.max(1_000, failure.retryAfterSeconds! * 1_000)
          : null;
    if (retryDelayMs === null) return;

    automaticHistoryRetryTimer.current = setTimeout(() => {
      automaticHistoryRetryTimer.current = null;
      automaticHistoryRetries.current.add(ticker);
      void refetchHistory();
    }, retryDelayMs);

    return () => {
      if (automaticHistoryRetryTimer.current)
        clearTimeout(automaticHistoryRetryTimer.current);
      automaticHistoryRetryTimer.current = null;
    };
  }, [
    historyRetryQuery.data,
    historyRetryQuery.error,
    analysisQuery.data,
    refetchHistory,
    selectedTicker,
  ]);

  const retryHistoryManually = useCallback(() => {
    const ticker = selectedTicker.toUpperCase();
    automaticHistoryRetries.current.add(ticker);
    if (automaticHistoryRetryTimer.current)
      clearTimeout(automaticHistoryRetryTimer.current);
    automaticHistoryRetryTimer.current = null;
    void refetchHistory();
  }, [refetchHistory, selectedTicker]);

  useEffect(() => {
    function handlePopState() {
      if (window.location.pathname !== "/analises") return;
      const queryTicker = new URLSearchParams(window.location.search).get(
        "ticker",
      );
      const ticker = queryTicker?.match(/^[A-Za-z]{4}[0-9]{1,2}$/)
        ? queryTicker.toUpperCase()
        : "";
      setSelectedTicker(ticker);
      setDays(null);
      setNotifiedTicker(null);
      pendingNotification.current = null;
    }

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const selectTicker = useCallback(
    (option: TickerOption) => {
      const ticker = option.ticker.toUpperCase();
      const url = new URL(window.location.href);
      url.searchParams.set("ticker", ticker);
      window.history.pushState({}, "", url);
      setDays(null);
      void load(ticker);
    },
    [load],
  );

  const history = useMemo(
    () =>
      (historyRetryQuery.data?.history ?? analysis?.history ?? [])
        .filter(
          ({ date, close }) =>
            Number.isFinite(Date.parse(date)) &&
            Number.isFinite(close) &&
            close > 0,
        )
        .sort((left, right) => left.date.localeCompare(right.date)),
    [analysis, historyRetryQuery.data],
  );
  const intervals = historyIntervals.filter(({ days }) =>
    hasPeriodCoverage(history, days),
  );
  const selectedDays =
    days !== null && intervals.some((interval) => interval.days === days)
      ? days
      : (intervals.at(-1)?.days ?? days ?? 365);
  const latestHistoryDate = history.at(-1)?.date;
  const historyStartDate = latestHistoryDate
    ? periodStart(latestHistoryDate, selectedDays)
    : null;
  const points = historyStartDate
    ? history.filter(
        (point) => new Date(`${point.date}T00:00:00Z`) >= historyStartDate,
      )
    : [];

  const sectionsWithData = (analysis?.fundamentals ?? []).filter(
    hasPeriodValues,
  );
  const annual = annualAnalysisPeriods(sectionsWithData);
  const interim = sectionsWithData.filter(
    (period) =>
      period.sourceDocument === "ITR" &&
      period.periodBasis === "year_to_date" &&
      !period.isDerived,
  );
  const discreteQuarters = sectionsWithData.filter(
    (period) =>
      period.periodBasis === "quarterly" && period.exerciseOrder !== "previous",
  );
  const sector = classifyCvmSector(analysis?.issuerSector);
  const visibleIndicators = (analysis?.indicators ?? []).filter(
    (indicator) =>
      indicator.value !== null &&
      Number.isFinite(indicator.value) &&
      !(indicator.key === "netMargin" && sector !== "non_financial"),
  );
  const price = analysis?.price ?? null;
  const hasPrice = price !== null && Number.isFinite(price) && price > 0;
  const quoteDate =
    analysis?.priceUpdatedAt &&
    Number.isFinite(Date.parse(analysis.priceUpdatedAt))
      ? new Intl.DateTimeFormat("pt-BR", {
          dateStyle: "short",
          timeStyle: "short",
          timeZone: "America/Sao_Paulo",
        }).format(new Date(analysis.priceUpdatedAt))
      : null;
  const hasHistory = points.length >= 2;
  const showInterimOrAnnual =
    annual.length > 0 || interim.length > 0 || discreteQuarters.length > 0;
  const hasContent =
    hasPrice ||
    hasHistory ||
    showInterimOrAnnual ||
    visibleIndicators.length > 0;
  const hasFinancialData = annual.length > 0 || visibleIndicators.length > 0;

  const canConfirmContent =
    (hasPrice && Boolean(quoteDate)) ||
    hasHistory ||
    hasFinancialData ||
    showInterimOrAnnual;

  useEffect(() => {
    const loadedAnalysis = analysisQuery.data;
    if (!loadedAnalysis) return;
    saveRecentTicker({
      ticker: loadedAnalysis.ticker.toUpperCase(),
      name: loadedAnalysis.companyName ?? loadedAnalysis.ticker.toUpperCase(),
      ...(loadedAnalysis.logoUrl ? { logoUrl: loadedAnalysis.logoUrl } : {}),
    });
    if (pendingNotification.current === loadedAnalysis.ticker) {
      if (!canConfirmContent) {
        toast.dismiss("stock-analysis-load");
        pendingNotification.current = null;
        return;
      }
      toast.success(
        loadedAnalysis.marketRateLimited
          ? `Dados disponíveis de ${loadedAnalysis.ticker} carregados.`
          : `Dados de ${loadedAnalysis.ticker} carregados com sucesso.`,
        {
          id: "stock-analysis-load",
        },
      );
      pendingNotification.current = null;
    }
  }, [analysisQuery.data, canConfirmContent]);

  const search = (
    <AnalysisStockSearch ticker={selectedTicker} onSelect={selectTicker} />
  );
  if (loading)
    return (
      <div className="space-y-4">
        {search}
        <AnalysisSkeleton ticker={selectedTicker} />
      </div>
    );
  if (error)
    return (
      <div className="space-y-4">
        {search}
        <Card>
          <CardHeader>
            <CardTitle>Consulta de ação</CardTitle>
            <CardDescription>
              Os dados de mercado podem ficar indisponíveis temporariamente.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            {showErrorInline && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button
              type="button"
              variant="outline"
              disabled={retryRemaining > 0}
              onClick={() => void load(selectedTicker)}
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              {retryRemaining > 0
                ? `Tente novamente em ${formatAnalysisWait(retryRemaining)}`
                : "Tentar novamente"}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  if (!analysis)
    return (
      <div className="space-y-5">
        {search}
        {recentTickers.length > 0 && (
          <section
            aria-labelledby="recent-analyses-title"
            className="space-y-2"
          >
            <h2
              id="recent-analyses-title"
              className="flex items-center gap-2 text-sm font-medium"
            >
              <Clock3
                className="size-4 text-muted-foreground"
                aria-hidden="true"
              />
              Consultadas recentemente
            </h2>
            <div className="flex flex-wrap gap-2">
              {recentTickers.map((option) => (
                <Button
                  key={option.ticker}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => selectTicker(option)}
                  aria-label={`Retomar análise de ${option.ticker}`}
                >
                  <span className="font-semibold tabular-nums">
                    {option.ticker}
                  </span>
                  <span className="max-w-40 truncate text-muted-foreground">
                    {option.name}
                  </span>
                </Button>
              ))}
            </div>
          </section>
        )}
        <Card className="border-dashed">
          <CardContent className="flex min-h-44 flex-col items-center justify-center gap-3 py-8 text-center">
            <span className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <Search className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-medium">
                Encontre uma empresa para analisar
              </h2>
              <p className="mt-1 max-w-lg text-sm text-muted-foreground">
                Pesquise pelo ticker ou nome para ver a cotação, o histórico de
                preço e os dados financeiros disponíveis.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );

  const roe = visibleIndicators.find((indicator) => indicator.key === "roe");
  const roePeriod = sectionsWithData.find(
    (period) =>
      period.referenceDate === roe?.referenceDate &&
      period.sourceDocument === roe?.sourceDocument &&
      period.equity !== null,
  );
  const indicatorIsStale = (key: StockAnalysis["indicators"][number]["key"]) =>
    Boolean(analysis.fundamentalsIsStale) ||
    ((key === "pe" || key === "pb") && Boolean(analysis.priceIsStale));
  const criteria = evaluateStockCriteria({
    instrument: analysis.instrumentType ?? "unknown",
    sector: analysis.issuerSector ?? null,
    indicators: visibleIndicators.filter(({ key }) => !indicatorIsStale(key)),
    equity: roePeriod?.equity ? Number(roePeriod.equity) : null,
    equityReferenceDate: roePeriod?.referenceDate ?? null,
    preferences: stockCriteriaPreferences,
  });
  const indicatorCriterion = (
    key: StockAnalysis["indicators"][number]["key"],
  ) => {
    const result =
      key === "roe"
        ? criteria.qualityCriteria.roe
        : key === "netMargin"
          ? undefined
          : criteria.valuationCriteria[key];
    return result?.status === "meets" || result?.status === "fails"
      ? result
      : undefined;
  };
  const selectedIntervalLabel = historyIntervals.find(
    (interval) => interval.days === selectedDays,
  )!.label;
  const firstVisiblePrice = points[0]?.close;
  const lastVisiblePrice = points.at(-1)?.close;
  const priceChange =
    intervals.some((interval) => interval.days === selectedDays) &&
    points.length >= 2 &&
    Number.isFinite(firstVisiblePrice) &&
    Number.isFinite(lastVisiblePrice) &&
    firstVisiblePrice! > 0
      ? (lastVisiblePrice! - firstVisiblePrice!) / firstVisiblePrice!
      : null;
  const priceChangeTone =
    priceChange === null || priceChange === 0
      ? "text-muted-foreground"
      : priceChange > 0
        ? "text-status-success"
        : "text-status-danger";

  const priceHistoryChart = (
    <PriceHistoryChart
      points={points}
      status={
        historyRetryQuery.data?.historyStatus ??
        (historyRetryQuery.isError
          ? "unavailable"
          : historyRetryQuery.isFetching
            ? "loading"
            : (analysis.historyStatus ??
              (history.length > 0 ? "available" : "unavailable")))
      }
      failure={
        historyRetryQuery.isError
          ? historyFailure
          : (historyRetryQuery.data?.historyStatus ??
                analysis.historyStatus) === "partial"
            ? undefined
            : historyFailure
      }
      retrying={historyRetryQuery.isFetching}
      retryError={historyRetryQuery.error instanceof Error}
      retryAfterSeconds={historyRetryRemaining}
      onRetry={analysis.marketRateLimited ? undefined : retryHistoryManually}
    />
  );
  const shouldShowHistoryStatus =
    !analysis.marketRateLimited &&
    (Boolean(historyFailure) ||
      historyRetryQuery.isFetching ||
      historyRetryQuery.isError);

  return (
    <div className="space-y-4">
      {search}
      <Card className="motion-content-reveal">
        <CardContent className="flex flex-wrap items-center gap-4 py-4 sm:flex-nowrap sm:gap-5">
          <AssetLogo
            ticker={analysis.ticker}
            name={analysis.companyName}
            logoUrl={analysis.logoUrl}
            size="xl"
          />
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
              {analysis.ticker}
            </h2>
            <p
              className="truncate text-sm text-muted-foreground"
              title={analysis.companyName ?? undefined}
            >
              {analysis.companyName ?? "Empresa não informada"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 sm:ml-auto">
            {hasPrice && (
              <div className="text-left sm:text-right">
                <p className="text-3xl font-semibold tracking-tight tabular-nums">
                  {money.format(price)}
                </p>
                <p
                  aria-label={
                    analysis.changePercent === null
                      ? "Variação do dia não informada"
                      : `Variação do dia: ${analysis.changePercent.toFixed(2)}%`
                  }
                  className={`inline-flex items-center gap-1 text-sm font-semibold tabular-nums ${analysis.changePercent === null || analysis.changePercent === 0 ? "text-muted-foreground" : analysis.changePercent > 0 ? "text-status-success" : "text-status-danger"}`}
                >
                  {analysis.changePercent === null ||
                  analysis.changePercent === 0 ? (
                    <Minus className="size-4" aria-hidden="true" />
                  ) : analysis.changePercent > 0 ? (
                    <ArrowUpRight className="size-4" aria-hidden="true" />
                  ) : (
                    <ArrowDownRight className="size-4" aria-hidden="true" />
                  )}
                  {analysis.changePercent === null
                    ? "—"
                    : `${analysis.changePercent > 0 ? "+" : ""}${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(analysis.changePercent)}%`}
                  <span className="sr-only">no dia</span>
                </p>
                {quoteDate && (
                  <p className="text-xs text-muted-foreground">
                    Cotação em {quoteDate}
                  </p>
                )}
                {analysis.priceIsStale && (
                  <p className="text-xs font-medium text-status-warning">
                    Cotação desatualizada
                  </p>
                )}
              </div>
            )}
            <TooltipProvider>
              {hasPrice && (
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Data da cotação"
                      className={
                        analysis.priceIsStale
                          ? "text-status-warning"
                          : "text-muted-foreground"
                      }
                    >
                      <Clock3 className="size-4" aria-hidden="true" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    aria-label="Data da cotação"
                    className="w-auto max-w-xs text-sm motion-reduce:animate-none"
                  >
                    {quoteDate
                      ? `${analysis.priceIsStale ? "Última cotação observada; não representa cotação atual" : "Cotação observada"} em ${quoteDate}`
                      : "Data da cotação não informada"}
                  </PopoverContent>
                </Popover>
              )}
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="ghost" size="icon" asChild>
                    <Link
                      href={getLearningClassHref("brazilian_equities")}
                      aria-label="Aprender sobre Ações e BDRs"
                    >
                      <BookOpen className="size-4" aria-hidden="true" />
                    </Link>
                  </Button>
                </TooltipTrigger>
                <TooltipContent className="motion-reduce:animate-none">
                  Aprender sobre Ações e BDRs
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
        </CardContent>
      </Card>
      {!hasContent &&
        (!analysis.fundamentalsRefresh ||
          analysis.fundamentalsRefresh.status === "completed") &&
        !analysis.marketRateLimited && (
          <p
            role="status"
            className="rounded-lg border p-4 text-sm text-muted-foreground"
          >
            Ainda não há dados suficientes para analisar esta empresa. Você pode
            buscar outra ação.
          </p>
        )}
      {hasHistory && (
        <Card>
          <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle>Cotação histórica</CardTitle>
              {priceChange !== null && (
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        aria-label={`Variação do preço no período · ${selectedIntervalLabel}`}
                        className={`mt-1 rounded-sm text-sm font-semibold tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${priceChangeTone}`}
                      >
                        {pricePercent.format(priceChange)}
                      </button>
                    </TooltipTrigger>
                    <TooltipContent className="motion-reduce:animate-none">
                      Variação do preço no período · {selectedIntervalLabel}.
                      Não inclui dividendos.
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              )}
            </div>
            {intervals.length > 0 && (
              <div
                className="flex flex-wrap gap-2 sm:justify-end"
                role="group"
                aria-label="Intervalo do histórico"
              >
                {intervals.map((interval) => (
                  <Button
                    key={interval.days}
                    type="button"
                    size="sm"
                    variant={
                      interval.days === selectedDays ? "default" : "outline"
                    }
                    aria-pressed={interval.days === selectedDays}
                    onClick={() => setDays(interval.days)}
                  >
                    {interval.label}
                  </Button>
                ))}
              </div>
            )}
          </CardHeader>
          <CardContent>{priceHistoryChart}</CardContent>
        </Card>
      )}
      {!hasHistory && shouldShowHistoryStatus && priceHistoryChart}
      {hasFinancialData && (
        <Card>
          <CardHeader className="pb-3">
            <h2 className="font-semibold">O que os dados mostram</h2>
          </CardHeader>
          <CardContent className="space-y-4">
            {annual.length > 0 && <StockAnalysisReading periods={annual} />}
            {visibleIndicators.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-medium">Indicadores financeiros</h3>
                <div
                  role="list"
                  aria-label="Indicadores disponíveis"
                  className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4"
                >
                  {visibleIndicators.map((indicator) => (
                    <FundamentalIndicatorCard
                      key={indicator.key}
                      indicator={indicator}
                      criterion={indicatorCriterion(indicator.key)}
                      stale={indicatorIsStale(indicator.key)}
                    />
                  ))}
                </div>
              </div>
            )}
            {analysis.fundamentalsIsStale && (
              <p role="status" className="text-xs text-muted-foreground">
                {analysis.fundamentalsFetchedAt &&
                Number.isFinite(Date.parse(analysis.fundamentalsFetchedAt))
                  ? `Valores financeiros desatualizados · conferidos em ${new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(analysis.fundamentalsFetchedAt))}.`
                  : "Valores financeiros desatualizados."}
              </p>
            )}
          </CardContent>
        </Card>
      )}
      {analysis.marketRateLimited && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm"
        >
          <p>
            {hasContent
              ? "A fonte limitou novas cotações. Mostramos apenas os dados disponíveis."
              : "A fonte limitou novas cotações e ainda não há dados suficientes para esta análise."}
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={marketRetryRemaining > 0 || analysisQuery.isFetching}
            onClick={() => void load(analysis.ticker)}
          >
            {marketRetryRemaining > 0
              ? `Tente novamente em ${formatAnalysisWait(marketRetryRemaining)}`
              : "Atualizar cotação"}
          </Button>
        </div>
      )}
      {analysis.fundamentalsRefresh &&
        (analysis.fundamentalsRefresh.status !== "completed" ||
          fundamentalsRefreshFailed) && (
          <Card
            className={
              fundamentalsRefreshFailed
                ? "border-status-warning/40 bg-status-warning/5"
                : "border-primary/20 bg-primary/5"
            }
          >
            <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div
                role="status"
                aria-live="polite"
                className="space-y-1 text-sm"
              >
                {fundamentalsRefreshFailed ? (
                  <>
                    <p className="font-medium">
                      Não foi possível atualizar os dados financeiros agora.
                    </p>
                    <p className="text-muted-foreground">
                      {fundamentalsFetchedAtLabel
                        ? `Exibindo os dados salvos em ${fundamentalsFetchedAtLabel}.`
                        : "Os dados financeiros ainda não estão disponíveis."}
                    </p>
                  </>
                ) : analysis.fundamentals.length > 0 ? (
                  <>
                    <p className="font-medium">
                      Atualizando os dados financeiros da CVM.
                    </p>
                    <p className="text-muted-foreground">
                      {fundamentalsFetchedAtLabel
                        ? `Mostrando os últimos dados salvos em ${fundamentalsFetchedAtLabel} enquanto a atualização termina.`
                        : "Os dados disponíveis continuam visíveis enquanto a atualização termina."}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-medium">
                      Buscando os dados financeiros da CVM.
                    </p>
                    <p className="text-muted-foreground">
                      Os indicadores aparecem assim que a consulta terminar.
                    </p>
                  </>
                )}
              </div>
              {fundamentalsRefreshFailed && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={fundamentalsRetryAfter > 0}
                  onClick={() =>
                    void requestFundamentalsRefresh(analysis.ticker)
                  }
                >
                  <RefreshCw className="size-4" aria-hidden="true" />
                  {fundamentalsRetryAfter > 0
                    ? `Tente novamente em ${fundamentalsRetryAfter}s`
                    : "Tentar novamente"}
                </Button>
              )}
            </CardContent>
          </Card>
        )}
      {annual.length > 1 && (
        <Card>
          <CardHeader>
            <CardTitle>
              Como os números mudaram nos últimos cinco anos
            </CardTitle>
            <CardDescription>
              Receita, lucro e patrimônio da empresa em cada ano disponível.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <FundamentalsEvolution periods={analysis.fundamentals} />
          </CardContent>
        </Card>
      )}
      {showInterimOrAnnual && (
        <Collapsible>
          <Card>
            <CardHeader className="pb-3">
              <div>
                <h2 className="font-semibold leading-none tracking-tight">
                  <CollapsibleTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-auto justify-between gap-3 p-0 text-left hover:bg-transparent"
                    >
                      <span>Ver dados detalhados</span>
                      <ChevronDown
                        className="size-4 shrink-0 transition-transform duration-200 [[data-state=open]_&]:rotate-180"
                        aria-hidden="true"
                      />
                    </Button>
                  </CollapsibleTrigger>
                </h2>
                <CardDescription className="mt-1">
                  Resultados por período, origem dos dados e como os números são
                  calculados.
                </CardDescription>
              </div>
            </CardHeader>
            <CollapsibleContent>
              <CardContent className="space-y-6 pt-0">
                <section
                  aria-labelledby="analysis-data-origin-title"
                  className="space-y-2 rounded-lg bg-muted/40 p-4 text-sm"
                >
                  <h3 id="analysis-data-origin-title" className="font-medium">
                    De onde vêm estes dados
                  </h3>
                  <p className="text-muted-foreground">
                    Os dados financeiros vêm de relatórios públicos das
                    empresas, consultados na Comissão de Valores Mobiliários. As
                    cotações vêm de uma fonte de dados do mercado. As datas
                    mostram a que período cada valor se refere.
                  </p>
                  <p className="text-muted-foreground">
                    A variação do preço não inclui dividendos e não representa o
                    retorno total do investimento. Valores ausentes não são
                    tratados como zero.
                  </p>
                </section>
                {annual.length > 0 && (
                  <section
                    aria-labelledby="annual-evidence-title"
                    className="space-y-3"
                  >
                    <h3 id="annual-evidence-title" className="font-medium">
                      Resultados anuais
                    </h3>
                    <FundamentalsGrid periods={annual} type="DFP" />
                  </section>
                )}
                {interim.length > 0 && (
                  <section
                    aria-labelledby="interim-evidence-title"
                    className="space-y-3"
                  >
                    <div>
                      <h3 id="interim-evidence-title" className="font-medium">
                        Atualizações durante o ano
                      </h3>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Mostra o total desde o começo do ano até a data
                        indicada. Para comparar anos completos, use os
                        resultados anuais.
                      </p>
                    </div>
                    <FundamentalsGrid periods={interim} type="ITR" />
                  </section>
                )}
                {discreteQuarters.length > 0 && (
                  <section
                    aria-labelledby="quarterly-evidence-title"
                    className="space-y-3"
                  >
                    <div>
                      <h3 id="quarterly-evidence-title" className="font-medium">
                        Resultados de cada trimestre
                      </h3>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Cada valor considera somente o trimestre indicado. Os
                        valores acumulados no ano aparecem na seção anterior.
                      </p>
                    </div>
                    <FundamentalsGrid periods={discreteQuarters} type="ITR" />
                  </section>
                )}
              </CardContent>
            </CollapsibleContent>
          </Card>
        </Collapsible>
      )}
    </div>
  );
}

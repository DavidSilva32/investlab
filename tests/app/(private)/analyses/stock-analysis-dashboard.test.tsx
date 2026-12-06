// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render as renderBase,
  screen,
  within,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import { StockAnalysisDashboard } from "@/app/(private)/analyses/_components/stock-analysis-dashboard";
import { QueryClientWrapper } from "../../../utils/query-client-wrapper";
import type { ReactNode } from "react";

function render(ui: ReactNode) {
  return renderBase(<QueryClientWrapper>{ui}</QueryClientWrapper>);
}

vi.mock("sonner", () => ({
  toast: {
    loading: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
    dismiss: vi.fn(),
  },
}));
vi.mock("recharts", () => ({
  Area: () => null,
  AreaChart: ({ data }: { data: Array<{ date: string }> }) => (
    <div
      data-points={data.map((point) => point.date).join(",")}
      data-testid="price-chart"
    />
  ),
  CartesianGrid: () => null,
  Bar: () => null,
  Cell: () => null,
  BarChart: ({
    children,
    data,
  }: {
    children: React.ReactNode;
    data: Array<{
      periodLabel?: string;
      equity?: number | null;
      sourceDocument?: string | null;
      referenceDate?: string | null;
    }>;
  }) => (
    <div
      data-periods={data.map((point) => point.periodLabel ?? "").join(",")}
      data-equity={data.map((point) => point.equity ?? "").join(",")}
      data-sources={data.map((point) => point.sourceDocument ?? "").join(",")}
      data-references={data.map((point) => point.referenceDate ?? "").join(",")}
      data-testid="annual-chart"
    >
      {children}
    </div>
  ),
  Legend: () => null,
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  Tooltip: () => null,
  XAxis: () => null,
  YAxis: () => null,
}));

const analysis = {
  ticker: "PETR4",
  cnpj: "33000167000101",
  companyName: "Petrobras",
  logoUrl: "https://icons.brapi.dev/icons/PETR4.svg",
  price: 30,
  priceUpdatedAt: "2026-09-19T15:30:00-03:00",
  changePercent: -1.25,
  history: [
    { date: "2026-09-19", close: 31 },
    { date: "2025-09-20", close: 25 },
    { date: "2026-08-25", close: 30 },
  ],
  fundamentals: [
    {
      referenceDate: "2025-12-31",
      sourceDocument: "DFP",
      revenue: "1000000",
      netIncome: "100000",
      equity: "500000",
    },
    {
      referenceDate: "2026-06-30",
      sourceDocument: "ITR",
      periodBasis: "year_to_date",
      revenue: "600000",
      netIncome: "60000",
      equity: "550000",
    },
  ],
  indicators: [
    {
      key: "pe",
      value: 8.4,
      unavailableReason: null,
      referenceDate: "2025-12-31",
      sourceDocument: "DFP",
    },
    {
      key: "pb",
      value: 1.2,
      unavailableReason: null,
      referenceDate: "2025-12-31",
      sourceDocument: "DFP",
    },
    {
      key: "roe",
      value: 18.4,
      unavailableReason: null,
      referenceDate: "2025-12-31",
      sourceDocument: "DFP",
    },
    {
      key: "netMargin",
      value: null,
      unavailableReason: "Sem demonstrativo compatível",
      referenceDate: null,
      sourceDocument: null,
    },
  ],
};
const marketSnapshot = (ticker = "PETR4") => ({
  ticker,
  cnpj: analysis.cnpj,
  companyName: ticker === "PETR4" ? "Petrobras" : "Vale",
  price: 30,
  priceUpdatedAt: "2026-09-19T15:30:00-03:00",
  changePercent: null,
});

const jsonResponse = (body: unknown, status = 200, headers?: HeadersInit) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("StockAnalysisDashboard", () => {
  it("shows the initial empty state when no ticker is selected", () => {
    render(<StockAnalysisDashboard />);

    expect(
      screen.getByRole("heading", {
        name: "Encontre uma empresa para analisar",
      }),
    ).toBeTruthy();
    expect(screen.queryByTestId("price-chart")).toBeNull();
  });

  it("ignores ticker popstate events outside the analyses route", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    render(<StockAnalysisDashboard />);

    window.history.pushState({}, "", "/?ticker=PETR4");
    await act(async () => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    expect(
      screen.getByRole("heading", {
        name: "Encontre uma empresa para analisar",
      }),
    ).toBeTruthy();
    expect(fetcher).not.toHaveBeenCalled();
    window.history.replaceState({}, "", "/");
  });

  it("loads price history separately after the quote and fundamentals response", async () => {
    const fetcher = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/market"))
        return Promise.resolve(jsonResponse(marketSnapshot()));
      if (url.endsWith("/history"))
        return Promise.resolve(
          jsonResponse({
            ticker: "PETR4",
            history: [
              { date: "2026-09-18", close: 29 },
              { date: "2026-09-19", close: 30 },
            ],
            historyStatus: "available",
          }),
        );
      return Promise.resolve(
        jsonResponse({
          ...analysis,
          history: [],
          historyStatus: "empty",
          fundamentalsRefresh: {
            status: "completed",
            retryAfter: null,
            errorCode: null,
          },
        }),
      );
    });
    vi.stubGlobal("fetch", fetcher);
    render(<StockAnalysisDashboard initialTicker="PETR4" />);

    await waitFor(() =>
      expect(
        fetcher.mock.calls.some(([input]) =>
          String(input).endsWith("/history"),
        ),
      ).toBe(true),
    );
    expect((await screen.findByTestId("price-chart")).dataset.points).toBe(
      "2026-09-18,2026-09-19",
    );
    expect(screen.getByText("R$ 30,00")).toBeTruthy();
  });

  it.each([
    [429, { "retry-after": "1" }],
    [502, undefined],
  ])(
    "retries the separate history request after HTTP %i",
    async (status, headers) => {
      let historyRequests = 0;
      const fetcher = vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/market"))
          return Promise.resolve(jsonResponse(marketSnapshot()));
        if (url.endsWith("/history")) {
          historyRequests += 1;
          return Promise.resolve(
            historyRequests === 1
              ? jsonResponse(
                  { message: "temporarily unavailable" },
                  status,
                  headers,
                )
              : jsonResponse({
                  ticker: "PETR4",
                  history: [{ date: "2026-09-19", close: 30 }],
                  historyStatus: "available",
                }),
          );
        }
        return Promise.resolve(
          jsonResponse({
            ...analysis,
            history: [],
            historyStatus: "empty",
            fundamentalsRefresh: {
              status: "completed",
              retryAfter: null,
              errorCode: null,
            },
          }),
        );
      });
      vi.stubGlobal("fetch", fetcher);
      render(<StockAnalysisDashboard initialTicker="PETR4" />);

      await waitFor(() => expect(historyRequests).toBe(2), { timeout: 5_000 });
    },
  );

  it("keeps saved fundamentals visible while a CVM refresh is running and polls for its status", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn((input: RequestInfo | URL) =>
      Promise.resolve(
        String(input).endsWith("/market")
          ? jsonResponse(marketSnapshot())
          : jsonResponse({
              ...analysis,
              fundamentalsIsStale: true,
              fundamentalsFetchedAt: "2026-10-01T14:30:00.000Z",
              fundamentalsRefresh: {
                status: "running",
                retryAfter: null,
                errorCode: null,
              },
            }),
      ),
    );
    vi.stubGlobal("fetch", fetcher);
    render(<StockAnalysisDashboard initialTicker="PETR4" />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(
      screen.getByText(/Mostrando os últimos dados salvos em 01\/10\/2026/),
    ).toBeTruthy();
    expect(screen.getByText("18,4%")).toBeTruthy();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(
      fetcher.mock.calls.filter(([input]) => String(input).endsWith("/PETR4")),
    ).toHaveLength(2);
    expect(
      screen.getByText("Atualizando os dados financeiros da CVM."),
    ).toBeTruthy();
  });

  it("starts an idle fundamentals refresh and exposes a retry after a failed refresh", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          ...analysis,
          fundamentalsRefresh: {
            status: "idle",
            retryAfter: null,
            errorCode: null,
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ state: { status: "running" }, requestId: "request-1" }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          ...analysis,
          fundamentalsRefresh: {
            status: "failed",
            retryAfter: "2026-10-19T10:00:00.000Z",
            errorCode: "provider_error",
          },
        }),
      );
    vi.stubGlobal("fetch", fetcher);
    render(<StockAnalysisDashboard initialTicker="PETR4" />);

    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
    expect(fetcher.mock.calls[1]?.[0]).toBe(
      "/api/analyses/stocks/PETR4/fundamentals/refresh",
    );
    expect(fetcher.mock.calls[1]?.[1]).toMatchObject({ method: "POST" });
    const retry = await screen.findByRole("button", {
      name: "Tentar novamente",
    });
    await userEvent.setup().click(retry);
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(4));
    expect(fetcher.mock.calls[3]?.[0]).toBe(
      "/api/analyses/stocks/PETR4/fundamentals/refresh",
    );
    expect(fetcher.mock.calls[3]?.[1]).toMatchObject({ method: "POST" });
  });

  it("does not display an invalid saved-data date after a refresh failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          ...analysis,
          fundamentalsFetchedAt: "not-a-date",
          fundamentalsRefresh: {
            status: "failed",
            retryAfter: null,
            errorCode: "provider_error",
          },
        }),
      ),
    );
    render(<StockAnalysisDashboard initialTicker="PETR4" />);

    expect(
      await screen.findByText(
        "Os dados financeiros ainda não estão disponíveis.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/Invalid Date/)).toBeNull();
  });

  it("keeps the latest saved date visible without a countdown after a refresh failure", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-20T12:00:00.000Z"));
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          ...analysis,
          fundamentalsFetchedAt: "2026-10-19T14:30:00.000Z",
          fundamentalsRefresh: {
            status: "failed",
            retryAfter: "2026-10-20T12:00:05.000Z",
            errorCode: "provider_error",
          },
        }),
      ),
    );
    render(<StockAnalysisDashboard initialTicker="PETR4" />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
      await Promise.resolve();
      await Promise.resolve();
      await vi.advanceTimersByTimeAsync(1_000);
    });

    expect(
      screen.getByText(/Exibindo os dados salvos em 19\/10\/2026/),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", {
        name: /tentar novamente|tente novamente em/i,
      }),
    ).toBeNull();
  });

  it("explains that fundamentals are still being fetched when the cache is empty", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          ...analysis,
          fundamentals: [],
          fundamentalsRefresh: {
            status: "running",
            retryAfter: null,
            errorCode: null,
          },
        }),
      ),
    );
    render(<StockAnalysisDashboard initialTicker="PETR4" />);

    expect(
      await screen.findByText("Buscando os dados financeiros da CVM."),
    ).toBeTruthy();
  });

  it("does not show an update notice after fundamentals refresh completes", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          ...analysis,
          fundamentalsRefresh: {
            status: "completed",
            retryAfter: null,
            errorCode: null,
          },
        }),
      ),
    );
    render(<StockAnalysisDashboard initialTicker="PETR4" />);

    await screen.findByRole("heading", { name: "PETR4" });
    expect(
      screen.queryByText("Atualizando os dados financeiros da CVM."),
    ).toBeNull();
    expect(
      screen.queryByText("Buscando os dados financeiros da CVM."),
    ).toBeNull();
  });

  it("uses a single quote request even when analysis is slow", async () => {
    let resolveAnalysis!: (response: Response) => void;
    const analysisResponse = new Promise<Response>((resolve) => {
      resolveAnalysis = resolve;
    });
    const fetcher = vi.fn((_input: RequestInfo | URL) => analysisResponse);
    vi.stubGlobal("fetch", fetcher);
    render(<StockAnalysisDashboard initialTicker="PETR4" />);

    await screen.findByText("Carregando análise...");
    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 150));
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0]?.[0]).toBe("/api/analyses/stocks/PETR4");
    resolveAnalysis(jsonResponse(analysis));
    expect(await screen.findByRole("heading", { name: "PETR4" })).toBeTruthy();
    expect(screen.getByText(/R\$\s*30,00/)).toBeTruthy();
  });

  it.each(["30", "90", "78076"])(
    "keeps Retry-After of %s seconds internal and retains the search",
    async (seconds) => {
      const fetcher = vi
        .fn()
        .mockResolvedValue(
          jsonResponse(
            { message: "Fonte de cotações temporariamente indisponível." },
            429,
            { "retry-after": seconds },
          ),
        );
      vi.stubGlobal("fetch", fetcher);
      render(<StockAnalysisDashboard initialTicker="PETR4" />);
      expect(
        await screen.findByText(
          "Não há dados para analisar esta empresa agora.",
        ),
      ).toBeTruthy();
      expect(screen.getByRole("combobox")).toBeTruthy();
      expect(
        screen.queryByRole("button", {
          name: /tentar novamente|tente novamente em/i,
        }),
      ).toBeNull();
      expect(fetcher).toHaveBeenCalledTimes(1);
    },
  );

  it("lets the user choose a different action after an unavailable search result", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/search?"))
        return jsonResponse({
          results: [
            { ticker: "PETR4", name: "Petrobras" },
            { ticker: "VALE3", name: "Vale" },
          ],
        });
      if (url.endsWith("/PETR4"))
        return jsonResponse({ message: "Limite: aguarde 4 horas." }, 429, {
          "retry-after": "14400",
        });
      return jsonResponse({
        ...analysis,
        ticker: "VALE3",
        companyName: "Vale",
      });
    });
    vi.stubGlobal("fetch", fetcher);
    render(<StockAnalysisDashboard />);
    const search = screen.getByRole("combobox");
    fireEvent.change(search, { target: { value: "Petrobras" } });
    fireEvent.click(
      await screen.findByRole("option", { name: /PETR4.*Petrobras/ }),
    );
    expect(
      await screen.findByText("Não há dados para analisar esta empresa agora."),
    ).toBeTruthy();
    expect(toast.dismiss).toHaveBeenCalledWith("stock-analysis-load");
    expect(toast.error).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: "PETR4" })).toBeNull();
    fireEvent.change(search, { target: { value: "Vale" } });
    fireEvent.click(await screen.findByRole("option", { name: /VALE3.*Vale/ }));
    expect(await screen.findByRole("heading", { name: "VALE3" })).toBeTruthy();
    expect(
      fetcher.mock.calls.filter(([url]) => String(url).endsWith("/PETR4")),
    ).toHaveLength(1);
  });

  it("offers a normal retry after a non-rate-limit error on initial load", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse({ message: "Não foi possível consultar a ação." }, 502),
        ),
    );
    render(<StockAnalysisDashboard initialTicker="PETR4" />);
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Não foi possível consultar a ação.",
    );
    expect(
      screen.getByRole("button", { name: "Tentar novamente" }),
    ).toHaveProperty("disabled", false);
  });

  it("shows useful saved financial data when the company name is absent", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse({ ...analysis, companyName: null, price: null }),
        ),
    );
    render(<StockAnalysisDashboard initialTicker="PETR4" />);
    expect(await screen.findByText("Empresa não informada")).toBeTruthy();
    expect(screen.getByText("18,4%")).toBeTruthy();
  });

  it.each([78076, undefined])(
    "keeps the saved analysis visible when quote wait is %s",
    async (retryAfterSeconds) => {
      let next = {
        ...analysis,
        price: null as number | null,
        changePercent: null as number | null,
        priceUpdatedAt: null as string | null,
        marketRateLimited: true,
        history: [],
        historyStatus: "unavailable",
        historyFailure: { reason: "rate_limited", retryAfterSeconds },
        fundamentalsRefresh: {
          status: "idle",
          retryAfter: null,
          errorCode: null,
        },
      };
      const fetcher = vi.fn((input: RequestInfo | URL) =>
        Promise.resolve(
          String(input).includes("/search?")
            ? jsonResponse({
                results: [{ ticker: "PETR4", name: "Petrobras" }],
              })
            : jsonResponse(next),
        ),
      );
      const analysisCalls = () =>
        fetcher.mock.calls.filter(
          ([url]) => String(url) === "/api/analyses/stocks/PETR4",
        );
      vi.stubGlobal("fetch", fetcher);
      render(<StockAnalysisDashboard />);
      const input = screen.getByRole("combobox");
      fireEvent.change(input, { target: { value: "PETR4" } });
      await userEvent
        .setup()
        .click(await screen.findByRole("option", { name: /PETR4.*Petrobras/ }));
      expect(
        await screen.findByText("Não há cotação nova para esta ação."),
      ).toBeTruthy();
      expect(screen.getByText("18,4%")).toBeTruthy();
      expect(screen.queryByText(/R\$\s*30,00/)).toBeNull();
      expect(analysisCalls().map(([url]) => url)).toEqual([
        "/api/analyses/stocks/PETR4",
      ]);
      expect(toast.success).toHaveBeenCalledWith(
        "Dados disponíveis de PETR4 carregados.",
        { id: "stock-analysis-load" },
      );
      if (retryAfterSeconds) {
        expect(
          screen.queryByRole("button", {
            name: /atualizar cotação|tente novamente em/i,
          }),
        ).toBeNull();
        fireEvent.change(input, { target: { value: "PETR" } });
        await userEvent
          .setup()
          .click(
            await screen.findByRole("option", { name: /PETR4.*Petrobras/ }),
          );
        expect(analysisCalls()).toHaveLength(1);
      } else {
        next = {
          ...next,
          price: 30,
          priceUpdatedAt: analysis.priceUpdatedAt,
          marketRateLimited: false,
          historyStatus: "available",
          fundamentalsRefresh: {
            status: "completed",
            retryAfter: null,
            errorCode: null,
          },
        };
        await userEvent
          .setup()
          .click(screen.getByRole("button", { name: "Atualizar cotação" }));
        expect(await screen.findByText(/R\$\s*30,00/)).toBeTruthy();
        expect(analysisCalls()).toHaveLength(2);
      }
    },
  );

  it("refreshes balances via the CVM route without retrying a limited quote", async () => {
    const state = (status: string) => ({
      status,
      retryAfter: null,
      errorCode: null,
    });
    const url = "/api/analyses/stocks/PETR4";
    const cvmUrl = `${url}/fundamentals/refresh`;
    let posted = false;
    let readsAfterPost = 0;
    const fetcher = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input) === cvmUrl) {
          if (init?.method === "POST") {
            posted = true;
            return jsonResponse({ state: state("running") });
          }
          const completed = posted && ++readsAfterPost > 1;
          return jsonResponse({
            ticker: "PETR4",
            cnpj: analysis.cnpj,
            fundamentalsRefresh: state(
              completed ? "completed" : posted ? "running" : "idle",
            ),
            fundamentals: completed ? analysis.fundamentals : [],
            indicators: completed
              ? analysis.indicators.filter(({ key }) => key === "roe")
              : [],
          });
        }
        return jsonResponse({
          ...analysis,
          marketRateLimited: true,
          price: null,
          priceUpdatedAt: null,
          history: [],
          historyStatus: "unavailable",
          historyFailure: { reason: "rate_limited", retryAfterSeconds: 21600 },
          fundamentalsRefresh: state("idle"),
          fundamentals: [],
          indicators: [],
        });
      },
    );
    vi.stubGlobal("fetch", fetcher);
    render(<StockAnalysisDashboard initialTicker="PETR4" />);
    expect(
      await screen.findByText("18,4%", {}, { timeout: 6000 }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", {
        name: /atualizar cotação|tente novamente em/i,
      }),
    ).toBeNull();
    expect(
      fetcher.mock.calls.filter(([input]) => String(input) === url),
    ).toHaveLength(1);
    expect(
      fetcher.mock.calls.filter(
        ([input, init]) => String(input) === cvmUrl && init?.method === "POST",
      ),
    ).toHaveLength(1);
    expect(
      fetcher.mock.calls.some(([input]) => String(input).endsWith("/history")),
    ).toBe(false);
  });

  it("stops CVM polling and leaves the quote on cooldown after a snapshot error", async () => {
    let requested = 0;
    const status = { status: "running", retryAfter: null, errorCode: null };
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).endsWith("/fundamentals/refresh")) {
        if (++requested > 1)
          return jsonResponse({ message: "CVM indisponível" }, 503);
        return jsonResponse({
          ticker: "PETR4",
          cnpj: analysis.cnpj,
          fundamentals: [],
          indicators: [],
          fundamentalsRefresh: status,
        });
      }
      return jsonResponse({
        ...analysis,
        marketRateLimited: true,
        price: null,
        priceUpdatedAt: null,
        history: [],
        historyStatus: "unavailable",
        fundamentals: [],
        indicators: [],
        historyFailure: { reason: "rate_limited", retryAfterSeconds: 21600 },
        fundamentalsRefresh: status,
      });
    });
    vi.stubGlobal("fetch", fetcher);
    render(<StockAnalysisDashboard initialTicker="PETR4" />);
    expect(
      await screen.findByText("Buscando os dados financeiros da CVM."),
    ).toBeTruthy();
    expect(
      await screen.findByText(
        "Não há dados para analisar esta empresa agora.",
        {},
        { timeout: 6000 },
      ),
    ).toBeTruthy();
    expect(
      fetcher.mock.calls.filter(
        ([url]) => String(url) === "/api/analyses/stocks/PETR4",
      ),
    ).toHaveLength(1);
    expect(requested).toBe(2);
    expect(screen.getByRole("combobox")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "PETR4" })).toBeNull();
  });

  it("does not start a CVM refresh for a rate limited ticker without a CNPJ", async () => {
    const fetcher = vi.fn(async () =>
      jsonResponse({
        ...analysis,
        cnpj: null,
        marketRateLimited: true,
        fundamentals: [],
        indicators: [],
        fundamentalsRefresh: {
          status: "idle",
          retryAfter: null,
          errorCode: null,
        },
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    render(<StockAnalysisDashboard initialTicker="PETR4" />);
    await screen.findByText(/Não há cotação nova para esta ação./);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("puts real data first and hides advanced forms and unavailable market blocks", async () => {
    const response = {
      ...analysis,
      issuerSector: "Energia Elétrica",
      price: null,
      priceUpdatedAt: null,
      marketRateLimited: true,
      history: [],
      historyStatus: "unavailable",
      historyFailure: { reason: "rate_limited", retryAfterSeconds: 78076 },
      indicators: analysis.indicators.map((indicator) =>
        ["pe", "pb"].includes(indicator.key)
          ? { ...indicator, value: null }
          : indicator.key === "netMargin"
            ? { ...indicator, value: 12.5 }
            : indicator,
      ),
    };
    const fetcher = vi.fn((input: RequestInfo | URL) =>
      Promise.resolve(
        String(input).endsWith("/manual-inputs")
          ? jsonResponse({ inputs: [] })
          : jsonResponse(response),
      ),
    );
    vi.stubGlobal("fetch", fetcher);
    render(<StockAnalysisDashboard initialTicker="PETR4" />);
    const heading = await screen.findByRole("heading", {
      name: "O que os dados mostram",
    });
    const notice = screen.getByText(/Não há cotação nova para esta ação./);
    expect(
      heading.compareDocumentPosition(notice) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.queryByText("Completar P/L e P/VP")).toBeNull();
    expect(screen.queryByRole("button", { name: "Limites" })).toBeNull();
    expect(screen.queryByText("Dentro do limite")).toBeNull();
    expect(screen.queryByText("Indisponível", { exact: true })).toBeNull();
    expect(screen.queryByText("Cotação histórica")).toBeNull();
    expect(screen.getByText("18,4%")).toBeTruthy();
    expect(screen.getByText("12,5%")).toBeTruthy();
    expect(fetcher).toHaveBeenCalledOnce();
    expect(
      screen.queryByRole("button", { name: "Ferramentas avançadas" }),
    ).toBeNull();
    expect(fetcher.mock.calls.map(([url]) => String(url))).not.toContain(
      "/api/analyses/stocks/PETR4/manual-inputs",
    );
  });

  it.each([
    ["identification only", {}, false],
    ["undated quote", { price: 28, priceUpdatedAt: null }, false],
    [
      "dated quote",
      { price: 28, priceUpdatedAt: analysis.priceUpdatedAt },
      true,
    ],
    ["valid price history", { history: analysis.history }, true],
    ["statements only", { fundamentals: analysis.fundamentals }, true],
    ["indicators only", { indicators: analysis.indicators }, true],
    [
      "unusable history",
      {
        history: [
          { date: "wrong-date", close: 12 },
          { date: "2026-09-18", close: 0 },
        ],
      },
      false,
    ],
  ] as const)(
    "only confirms usable data after choosing a company: %s",
    async (_, data, shouldConfirm) => {
      const response = {
        ...analysis,
        ticker: "BBSE3",
        companyName: "BB Seguridade",
        price: null,
        priceUpdatedAt: null,
        history: [],
        fundamentals: [],
        indicators: [],
        marketRateLimited: true,
        historyStatus: "unavailable",
        historyFailure: { reason: "rate_limited", retryAfterSeconds: 21600 },
        ...data,
      };
      const fetcher = vi.fn((input: RequestInfo | URL) =>
        Promise.resolve(
          String(input).includes("/search?")
            ? jsonResponse({
                results: [{ ticker: "BBSE3", name: "BB Seguridade" }],
              })
            : jsonResponse(response),
        ),
      );
      vi.stubGlobal("fetch", fetcher);
      render(<StockAnalysisDashboard />);
      fireEvent.change(screen.getByRole("combobox"), {
        target: { value: "BBSE3" },
      });
      fireEvent.click(
        await screen.findByRole("option", { name: /BBSE3.*BB Seguridade/ }),
      );
      if (shouldConfirm) {
        await screen.findByRole("heading", { name: "BBSE3" });
        expect(
          screen.getAllByText("Não há cotação nova para esta ação."),
        ).toHaveLength(1);
      } else {
        expect(
          await screen.findByText(
            "Não há dados para analisar esta empresa agora.",
          ),
        ).toBeTruthy();
        expect(screen.queryByRole("heading", { name: "BBSE3" })).toBeNull();
      }
      if (shouldConfirm) {
        expect(toast.success).toHaveBeenCalledWith(
          "Dados disponíveis de BBSE3 carregados.",
          { id: "stock-analysis-load" },
        );
      } else {
        expect(toast.dismiss).toHaveBeenCalledWith("stock-analysis-load");
        expect(toast.success).not.toHaveBeenCalled();
      }
      expect(
        fetcher.mock.calls
          .map(([url]) => String(url))
          .filter((url) => url.includes("/stocks/BBSE3")),
      ).toEqual(["/api/analyses/stocks/BBSE3"]);
    },
  );

  it.each([true, false])(
    "uses just one status when no data is useful (limited=%s)",
    async (marketRateLimited) => {
      const fetcher = vi.fn().mockResolvedValue(
        jsonResponse({
          ...analysis,
          price: 0,
          priceUpdatedAt: "invalid",
          history: [],
          marketRateLimited,
          fundamentals: [
            {
              referenceDate: "2025-12-31",
              sourceDocument: "DFP",
              revenue: "",
              netIncome: "oops",
              equity: null,
            },
          ],
          indicators: [{ ...analysis.indicators[0], value: null }],
          fundamentalsRefresh: {
            status: "completed",
            retryAfter: null,
            errorCode: null,
          },
        }),
      );
      vi.stubGlobal("fetch", fetcher);
      render(<StockAnalysisDashboard initialTicker="PETR4" />);
      expect(
        await screen.findByText(
          "Não há dados para analisar esta empresa agora.",
        ),
      ).toBeTruthy();
      expect(screen.queryByRole("heading", { name: "PETR4" })).toBeNull();
      expect(screen.getByRole("combobox")).toBeTruthy();
      expect(screen.queryByText("Cotação histórica")).toBeNull();
      expect(screen.queryByText("Ver dados detalhados")).toBeNull();
      expect(screen.queryByText("O que os dados mostram")).toBeNull();
      expect(screen.queryByText(/R\$\s*0,00/)).toBeNull();
    },
  );

  it("keeps a useful saved chart visible during a quote limit without offering a second retry", async () => {
    const fetcher = vi.fn().mockResolvedValue(
      jsonResponse({
        ...analysis,
        marketRateLimited: true,
        fundamentalsIsStale: true,
        fundamentalsFetchedAt: null,
        historyStatus: "partial",
        historyFailure: { reason: "rate_limited", retryAfterSeconds: 78076 },
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    render(<StockAnalysisDashboard initialTicker="PETR4" />);
    expect(await screen.findByTestId("price-chart")).toBeTruthy();
    expect(
      screen.getByText("Valores financeiros desatualizados."),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", {
        name: /atualizar cotação|tente novamente em/i,
      }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Tentar novamente" }),
    ).toBeNull();
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("labels the last observed quote and retrieval time of stale financial data", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          ...analysis,
          priceIsStale: true,
          fundamentalsIsStale: true,
          fundamentalsFetchedAt: "2026-10-01T14:30:00.000Z",
        }),
      ),
    );
    render(<StockAnalysisDashboard initialTicker="PETR4" />);

    const learningLink = await screen.findByRole("link", {
      name: "Aprender sobre Ações e BDRs",
    });
    expect(
      screen
        .getByRole("img", { name: "Identidade de Petrobras" })
        .querySelector("img")
        ?.getAttribute("src"),
    ).toBe(analysis.logoUrl);
    expect(learningLink.querySelector("svg")).toBeTruthy();
    expect(
      screen.getByRole("img", { name: "Identidade de Petrobras" }).style.width,
    ).toBe("64px");
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Data da cotação" }));
    await screen.findByRole("dialog", { name: "Data da cotação" });
    expect(learningLink.getAttribute("href")).toBe(
      "/aprender?class=brazilian_equities#class-content",
    );

    expect(
      await screen.findByText(
        /Valores financeiros desatualizados.*conferidos em/,
      ),
    ).toBeTruthy();
    expect(
      screen.getByRole("dialog", { name: "Data da cotação" }).textContent,
    ).toContain("Última cotação observada; não representa cotação atual");
    expect(screen.getByText("Cotação desatualizada")).toBeTruthy();
  });

  it("toasts a selected ticker API failure without duplicating it inline", async () => {
    let analysisRequests = 0;
    const user = userEvent.setup();
    const fetcher = vi.fn((input: RequestInfo | URL) =>
      String(input).endsWith("/market")
        ? Promise.resolve(jsonResponse(marketSnapshot("VALE3")))
        : String(input).includes("/search?")
          ? Promise.resolve(
              jsonResponse({ results: [{ ticker: "VALE3", name: "Vale" }] }),
            )
          : Promise.resolve(
              analysisRequests++ === 0
                ? jsonResponse(
                    { message: "Consulta indisponível para Vale." },
                    503,
                  )
                : jsonResponse({
                    ...analysis,
                    ticker: "VALE3",
                    companyName: "Vale",
                  }),
            ),
    );
    vi.stubGlobal("fetch", fetcher);
    render(<StockAnalysisDashboard />);

    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "Vale" },
    });
    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 251));
    });
    fireEvent.click(await screen.findByRole("option", { name: /VALE3.*Vale/ }));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Consulta indisponível para Vale.",
        { id: "stock-analysis-load" },
      ),
    );
    expect(screen.queryByRole("alert")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(
      await screen.findByRole("button", { name: "Data da cotação" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Aprender sobre Ações e BDRs" }),
    ).toBeTruthy();
  });

  it("updates the share URL and ignores an older ticker response", async () => {
    vi.useFakeTimers();
    const advance = async (ms: number) => {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
    };
    let resolveInitial!: (response: Response) => void;
    const initialResponse = new Promise<Response>((resolve) => {
      resolveInitial = resolve;
    });
    let initialResponseUsed = false;
    const fetcher = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/search?"))
        return Promise.resolve(
          jsonResponse({ results: [{ ticker: "VALE3", name: "Vale" }] }),
        );
      if (url.endsWith("/VALE3"))
        return Promise.resolve(
          jsonResponse({ ...analysis, ticker: "VALE3", companyName: "Vale" }),
        );
      if (url.endsWith("/PETR4")) {
        if (initialResponseUsed) return Promise.resolve(jsonResponse(analysis));
        initialResponseUsed = true;
        return initialResponse;
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetcher);
    const { unmount } = render(
      <StockAnalysisDashboard initialTicker="PETR4" />,
    );
    expect(initialResponseUsed).toBe(true);

    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "Vale" },
    });
    await advance(250); // Search debounce.
    await advance(1); // React Query's notification.
    fireEvent.click(screen.getByRole("option", { name: /VALE3.*Vale/ }));
    expect(window.location.search).toBe("?ticker=VALE3");
    await advance(1);
    expect(screen.getByRole("heading", { name: "VALE3" })).toBeTruthy();

    await act(async () => {
      resolveInitial(jsonResponse(analysis));
      await initialResponse;
    });
    await advance(1);
    expect(screen.getByRole("heading", { name: "VALE3" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "PETR4" })).toBeNull();
    expect((screen.getByRole("combobox") as HTMLInputElement).value).toBe(
      "VALE3",
    );

    fetcher.mockClear();
    vi.mocked(toast.loading).mockClear();
    vi.mocked(toast.success).mockClear();
    vi.mocked(toast.error).mockClear();
    act(() => {
      window.history.pushState({}, "", "/analises?ticker=PETR4");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await advance(1);
    await advance(1);
    expect(screen.getByRole("heading", { name: "PETR4" })).toBeTruthy();
    expect((screen.getByRole("combobox") as HTMLInputElement).value).toBe(
      "PETR4",
    );
    expect(fetcher).toHaveBeenCalledWith("/api/analyses/stocks/PETR4");
    expect(toast.loading).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();

    act(() => {
      window.history.pushState({}, "", "/analises?ticker=bad");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await advance(1);
    expect((screen.getByRole("combobox") as HTMLInputElement).value).toBe("");
    expect(screen.getByText("Encontre uma empresa para analisar")).toBeTruthy();

    unmount();
    fetcher.mockClear();
    window.history.pushState({}, "", "/analises?ticker=VALE3");
    window.dispatchEvent(new PopStateEvent("popstate"));
    await advance(250);
    expect(fetcher).not.toHaveBeenCalled();
    expect(toast.loading).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    window.history.replaceState({}, "", "/");
  });

  it("renders chronological chart data, interval controls, units, and fundamentals", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(analysis)));
    render(<StockAnalysisDashboard initialTicker={"PETR4"} />);

    const chart = await screen.findByTestId("price-chart");
    const chartTitle = screen.getByText("Cotação histórica");
    const summary = screen.getByRole("heading", {
      name: "O que os dados mostram",
    });
    expect(
      chartTitle.compareDocumentPosition(summary) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(chart.dataset.points).toBe("2025-09-20,2026-08-25,2026-09-19");
    expect(screen.getByRole("button", { name: "1 ano" })).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: "Variação do preço no período · 1 ano",
      }),
    ).toBeTruthy();
    const assetSummary = screen.getByRole("img", {
      name: "Identidade de Petrobras",
    }).parentElement;
    expect(assetSummary?.textContent).toContain("PETR4");
    expect(assetSummary?.textContent).toMatch(/R\$\s*30,00/);
    expect(assetSummary?.textContent).not.toContain(
      "Variação do preço no período",
    );
    expect(screen.queryByText("Ativo consultado")).toBeNull();
    expect(screen.getByText(/\+24(?:,00)?%/).className).toContain(
      "text-status-success",
    );
    expect(
      screen
        .getByRole("button", { name: "1 ano" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getByRole("button", { name: "6 meses" })).toBeTruthy();
    expect(screen.getByText(/30,00/)).toBeTruthy();
    expect(screen.getByText("8,4x")).toBeTruthy();
    expect(screen.getByText("1,2x")).toBeTruthy();
    expect(screen.getByText("18,4%")).toBeTruthy();
    expect(
      screen.queryByText("Faltam dados compatíveis de receita e lucro."),
    ).toBeNull();
    expect(
      screen.queryByText("Alguns indicadores não têm dados suficientes."),
    ).toBeNull();
    await userEvent.setup().click(
      screen.getByRole("button", {
        name: /ver dados detalhados/i,
      }),
    );
    expect(
      await screen.findByText(/Mostra o total desde o começo do ano/),
    ).toBeTruthy();
    expect(await screen.findByText(/De onde vêm estes dados/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\b(DFP|ITR|LTM)\b/);

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "1 mês" }));
    expect(chart.dataset.points).toBe("2026-08-25,2026-09-19");
    expect(
      screen.getByRole("button", {
        name: "Variação do preço no período · 1 mês",
      }),
    ).toBeTruthy();
    expect(screen.getByText(/\+3,33%/)).toBeTruthy();
    expect(
      screen
        .getByRole("button", { name: "1 mês" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      screen
        .getByRole("button", { name: "1 ano" })
        .getAttribute("aria-pressed"),
    ).toBe("false");
    expect(screen.getByLabelText("Variação do dia: -1.25%")).toBeTruthy();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Data da cotação" }));
    expect(
      (await screen.findByRole("dialog", { name: "Data da cotação" }))
        .textContent,
    ).toContain("Cotação observada em");
    expect(
      screen.getByRole("group", { name: "Intervalo do histórico" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "5 anos" })).toBeNull();
  });

  it("shows a one-year interval when the trading history is within a week of the calendar window", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          ...analysis,
          history: [
            { date: "2025-10-01", close: 25 },
            { date: "2026-09-24", close: 31 },
          ],
        }),
      ),
    );
    render(<StockAnalysisDashboard initialTicker={"PETR4"} />);

    expect(await screen.findByRole("button", { name: "1 ano" })).toBeTruthy();
  });

  it("shows a negative change in the selected period in red", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          ...analysis,
          history: [
            { date: "2025-09-19", close: 31 },
            { date: "2026-09-19", close: 25 },
          ],
        }),
      ),
    );
    const { container } = render(
      <StockAnalysisDashboard initialTicker="PETR4" />,
    );

    expect(await screen.findByText("-19,35%")).toBeTruthy();
    expect(container.querySelector(".text-status-danger")).toBeTruthy();
  });

  it("defaults to the longest covered fallback interval and presents it as partial history", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          ...analysis,
          historyStatus: "partial",
          historyFailure: { reason: "http_error" },
          history: [
            { date: "2026-07-22", close: 10 },
            { date: "2026-08-20", close: 11 },
            { date: "2026-10-20", close: 12 },
          ],
        }),
      ),
    );
    render(<StockAnalysisDashboard initialTicker="PETR4" />);

    const selectedPeriod = await screen.findByRole("button", {
      name: "3 meses",
    });
    expect(selectedPeriod.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("+20%")).toBeTruthy();
    expect(screen.getByText(/Exibindo cotações de/)).toBeTruthy();
    expect(
      screen.queryByText("A fonte de cotações recusou a consulta."),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Tentar novamente" }),
    ).toBeNull();
  });

  it("omits a blank chart when history is empty without an actionable failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ ...analysis, history: [] })),
    );
    render(<StockAnalysisDashboard initialTicker="PETR4" />);

    await screen.findByRole("heading", { name: "PETR4" });
    expect(screen.queryByText("Cotação histórica")).toBeNull();
    expect(
      screen.queryByText("Histórico temporariamente indisponível"),
    ).toBeNull();
  });

  it.each([false, true])(
    "uses criterion colors only for current market and financial data (stale=%s)",
    async (stale) => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          jsonResponse({
            ...analysis,
            instrumentType: "stock",
            issuerSector: "Petróleo e Gás",
            priceIsStale: stale,
            indicators: analysis.indicators.map((indicator) =>
              indicator.key === "pe"
                ? {
                    ...indicator,
                    periodBasis: "annual",
                    marketDataDate: analysis.priceUpdatedAt,
                  }
                : indicator.key === "pb"
                  ? {
                      ...indicator,
                      value: 3,
                      marketDataDate: analysis.priceUpdatedAt,
                    }
                  : indicator,
            ),
          }),
        ),
      );
      render(<StockAnalysisDashboard initialTicker="PETR4" />);
      await screen.findByRole("heading", { name: "O que os dados mostram" });
      expect(
        screen.getByRole("listitem", {
          name: stale ? /^P\/L: .*Desatualizado/ : /^P\/L: .*Dentro do limite/,
        }),
      ).toBeTruthy();
      expect(
        screen.getByRole("listitem", {
          name: stale ? /^P\/VP: .*Desatualizado/ : /^P\/VP: .*Fora do limite/,
        }),
      ).toBeTruthy();
    },
  );

  it("shows zero change neutrally", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          ...analysis,
          history: [
            { date: "2025-09-19", close: 30 },
            { date: "2026-09-19", close: 30 },
          ],
        }),
      ),
    );
    render(<StockAnalysisDashboard initialTicker="PETR4" />);
    expect(
      (await screen.findByText("0%", { exact: true })).className,
    ).toContain("text-muted-foreground");
  });

  it("omits the variation badge when starting price is zero", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          ...analysis,
          ticker: "ITUB4",
          history: [
            { date: "2025-09-19", close: 0 },
            { date: "2026-09-19", close: 30 },
          ],
        }),
      ),
    );
    render(<StockAnalysisDashboard initialTicker="ITUB4" />);
    await screen.findByRole("heading", { name: "ITUB4" });
    expect(
      screen.queryByRole("button", {
        name: "Variação do preço no período · 1 ano",
      }),
    ).toBeNull();
    expect(screen.queryByText("Indisponível", { exact: true })).toBeNull();
  });

  it("offers five years only when the history covers that period", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          ...analysis,
          history: [
            { date: "2019-02-28", close: 25 },
            { date: "2024-02-29", close: 31 },
          ],
        }),
      ),
    );
    render(<StockAnalysisDashboard initialTicker={"PETR4"} />);

    const fiveYears = await screen.findByRole("button", { name: "5 anos" });
    await userEvent.setup().click(fiveYears);
    const chart = await screen.findByTestId("price-chart");
    expect(chart.dataset.points).toBe("2019-02-28,2024-02-29");
  });

  it("keeps the analysis available when its CNPJ is unresolved", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(jsonResponse({ ...analysis, cnpj: null })),
    );
    render(<StockAnalysisDashboard initialTicker="PETR4" />);

    expect(
      await screen.findByRole("button", { name: "Data da cotação" }),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: "PETR4" })).toBeTruthy();
  });

  it("shows a loading state before the request resolves", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockReturnValue(new Promise(() => undefined)),
    );
    render(<StockAnalysisDashboard initialTicker={"PETR4"} />);
    expect(screen.getByText("Carregando análise...")).toBeTruthy();
    expect(screen.getByRole("generic", { busy: true })).toBeTruthy();
    expect(
      screen.queryByRole("link", { name: "Aprender sobre Ações e BDRs" }),
    ).toBeNull();
  });

  it("shows a loading message while retrying only the history", async () => {
    let resolveHistory!: (response: Response) => void;
    const pendingHistory = new Promise<Response>((resolve) => {
      resolveHistory = resolve;
    });
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          ...analysis,
          history: [],
          historyStatus: "unavailable",
          historyFailure: { reason: "rate_limited" },
        }),
      )
      .mockReturnValueOnce(pendingHistory);
    vi.stubGlobal("fetch", fetcher);
    render(<StockAnalysisDashboard initialTicker="PETR4" />);

    expect(
      await screen.findByText("Histórico temporariamente indisponível"),
    ).toBeTruthy();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Tentar novamente" }));

    expect(
      await screen.findByText("Carregando histórico de cotações"),
    ).toBeTruthy();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[1]?.[0]).toBe(
      "/api/analyses/stocks/PETR4/history",
    );

    resolveHistory(
      jsonResponse({
        ticker: "PETR4",
        history: [
          { date: "2025-09-19", close: 25 },
          { date: "2026-09-19", close: 31 },
        ],
        historyStatus: "available",
      }),
    );
    await waitFor(() =>
      expect(screen.getByTestId("price-chart").dataset.points).toBe(
        "2025-09-19,2026-09-19",
      ),
    );
  });

  it("automatically retries one transient history failure once", async () => {
    vi.useFakeTimers();
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          ...analysis,
          history: [],
          historyStatus: "unavailable",
          historyFailure: { reason: "provider_error" },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          ticker: "PETR4",
          history: [
            { date: "2025-09-19", close: 25 },
            { date: "2026-09-19", close: 31 },
          ],
          historyStatus: "available",
        }),
      );
    vi.stubGlobal("fetch", fetcher);
    render(<StockAnalysisDashboard initialTicker="PETR4" />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(
      screen.getByText("Histórico temporariamente indisponível"),
    ).toBeTruthy();
    expect(fetcher).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(999);
      await Promise.resolve();
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
      await Promise.resolve();
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    const chart = screen.getByTestId("price-chart");
    expect(chart.dataset.points).toBe("2025-09-19,2026-09-19");
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[1]?.[0]).toBe(
      "/api/analyses/stocks/PETR4/history",
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("waits for a short Retry-After before one automatic history retry", async () => {
    vi.useFakeTimers();
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          ...analysis,
          history: [],
          historyStatus: "unavailable",
          historyFailure: { reason: "rate_limited", retryAfterSeconds: 0.5 },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          ticker: "PETR4",
          history: [
            { date: "2025-09-19", close: 25 },
            { date: "2026-09-19", close: 31 },
          ],
          historyStatus: "available",
        }),
      );
    vi.stubGlobal("fetch", fetcher);
    render(<StockAnalysisDashboard initialTicker="PETR4" />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(999);
      await Promise.resolve();
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("price-chart").dataset.points).toBe(
      "2025-09-19,2026-09-19",
    );
  });

  it("does not automatically retry when Retry-After exceeds its safe window", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn().mockResolvedValue(
      jsonResponse({
        ...analysis,
        history: [],
        historyStatus: "unavailable",
        historyFailure: { reason: "rate_limited", retryAfterSeconds: 301 },
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    render(<StockAnalysisDashboard initialTicker="PETR4" />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(301_000);
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("lets a manual history retry cancel the scheduled automatic retry", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          ...analysis,
          history: [],
          historyStatus: "unavailable",
          historyFailure: { reason: "provider_error" },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          ticker: "PETR4",
          history: [
            { date: "2025-09-19", close: 25 },
            { date: "2026-09-19", close: 31 },
          ],
          historyStatus: "available",
        }),
      );
    vi.stubGlobal("fetch", fetcher);
    render(<StockAnalysisDashboard initialTicker="PETR4" />);
    await screen.findByText("Histórico temporariamente indisponível");
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    const chart = await screen.findByTestId("price-chart");
    expect(chart.dataset.points).toBe("2025-09-19,2026-09-19");
    await new Promise((resolve) => setTimeout(resolve, 1_100));
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("cancels the pending automatic history retry when the analysis unmounts", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn().mockResolvedValue(
      jsonResponse({
        ...analysis,
        history: [],
        historyStatus: "unavailable",
        historyFailure: { reason: "timeout" },
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    const view = render(<StockAnalysisDashboard initialTicker="PETR4" />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    view.unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each(["authentication", "http_error", "invalid_response"] as const)(
    "does not automatically retry definitive history failures (%s)",
    async (reason) => {
      vi.useFakeTimers();
      const fetcher = vi.fn().mockResolvedValue(
        jsonResponse({
          ...analysis,
          history: [],
          historyStatus: "unavailable",
          historyFailure: { reason },
        }),
      );
      vi.stubGlobal("fetch", fetcher);
      render(<StockAnalysisDashboard initialTicker="PETR4" />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5_000);
      });

      expect(fetcher).toHaveBeenCalledTimes(1);
    },
  );

  it("does not automatically retry an unavailable full analysis when its quote cooldown expires", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-20T12:00:00.000Z"));
    const fetcher = vi.fn().mockResolvedValue(
      jsonResponse({ message: "temporarily unavailable" }, 429, {
        "retry-after": "1",
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    render(<StockAnalysisDashboard initialTicker="PETR4" />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(
      screen.getByText("Não há dados para analisar esta empresa agora."),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", {
        name: /tentar novamente|tente novamente em/i,
      }),
    ).toBeNull();
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("honors the history provider Retry-After independently of the analysis request", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-20T12:00:00.000Z"));
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          ...analysis,
          history: [],
          historyStatus: "unavailable",
          historyFailure: { reason: "rate_limited", retryAfterSeconds: 1 },
        }),
      ),
    );
    render(<StockAnalysisDashboard initialTicker="PETR4" />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(
      screen.queryByRole("button", { name: /tentar novamente|aguarde/i }),
    ).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
      await Promise.resolve();
    });
    expect(
      screen
        .getByRole("button", { name: "Tentar novamente" })
        .hasAttribute("disabled"),
    ).toBe(false);
  });

  it.each([
    ["seconds", "1", false],
    ["HTTP date", "Sat, 10 Oct 2026 12:00:01 GMT", false],
    ["missing header", null, true],
    ["invalid header", "invalid", true],
  ])(
    "honors Retry-After from a direct history HTTP 429 (%s)",
    async (_label, retryAfter, retryVisible) => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-10-10T12:00:00.000Z"));
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse({
            ...analysis,
            history: [],
            historyStatus: "unavailable",
            historyFailure: { reason: "provider_error" },
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse({ message: "temporarily unavailable" }, 429, {
            ...(retryAfter ? { "retry-after": retryAfter } : {}),
          }),
        );
      vi.stubGlobal("fetch", fetchMock);
      render(<StockAnalysisDashboard initialTicker="PETR4" />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
        await Promise.resolve();
        await Promise.resolve();
      });

      fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(
        screen.queryByRole("button", { name: "Tentar novamente" }) !== null,
      ).toBe(retryVisible);
      expect(screen.queryByRole("button", { name: /aguarde/i })).toBeNull();
      expect(fetchMock).toHaveBeenCalledTimes(2);
    },
  );

  it("opens indicator help by click and closes it with Escape", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(analysis)));
    render(<StockAnalysisDashboard initialTicker={"PETR4"} />);
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", {
        name: /ajuda sobre p\/l/i,
      }),
    );
    expect(
      await screen.findByText(/Compara o valor de mercado da empresa/i),
    ).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(
      screen.queryByText(/Compara o valor de mercado da empresa/i),
    ).toBeNull();
  });
});
it("handles missing company and price data with no available history interval", async () => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      jsonResponse({
        ...analysis,
        companyName: null,
        price: null,
        changePercent: null,
        history: [{ date: "2026-09-19", close: 31 }],
        fundamentals: [],
        indicators: [],
      }),
    ),
  );
  render(<StockAnalysisDashboard initialTicker={"PETR4"} />);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
    await Promise.resolve();
    await Promise.resolve();
  });

  expect(screen.queryByText("Empresa não informada")).toBeNull();
  expect(
    screen.getByText(/Não há dados para analisar esta empresa agora./),
  ).toBeTruthy();
  expect(screen.queryByLabelText("Variação do dia não informada")).toBeNull();
  expect(screen.queryByText("—")).toBeNull();
  expect(
    screen.queryByRole("button", { name: /Variação do preço no período/ }),
  ).toBeNull();
  expect(
    screen.queryByRole("button", { name: /ver dados detalhados/i }),
  ).toBeNull();
  expect(
    screen.queryByRole("button", { name: /ferramentas avançadas/i }),
  ).toBeNull();
});

it("returns to search when a successful response has no analysis body", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(null)));
  render(<StockAnalysisDashboard initialTicker={"PETR4"} />);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
    await Promise.resolve();
    await Promise.resolve();
  });
  expect(screen.getByLabelText("Pesquisar ação")).toBeTruthy();
  expect(screen.queryByText("Ativo consultado")).toBeNull();
  expect(
    screen.queryByRole("link", { name: "Aprender sobre Ações e BDRs" }),
  ).toBeNull();
});

it("starts with an empty search and does not fetch a default company", () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  render(<StockAnalysisDashboard />);
  expect(screen.getByLabelText("Pesquisar ação")).toBeTruthy();
  expect(screen.getByText("Encontre uma empresa para analisar")).toBeTruthy();
  expect(fetcher).not.toHaveBeenCalled();
});

it("renders the server snapshot without reading browser storage", () => {
  const queryClient = new QueryClient();
  const markup = renderToString(
    <QueryClientProvider client={queryClient}>
      <StockAnalysisDashboard />
    </QueryClientProvider>,
  );

  expect(markup).toContain("Encontre uma empresa para analisar");
  queryClient.clear();
});

const recentScopeKey = "investlab:analyses:recent-tickers:test-account";

it("offers recent tickers stored locally and lets the user resume one", async () => {
  window.localStorage.setItem(
    recentScopeKey,
    JSON.stringify([
      { ticker: "PETR4", name: "Petrobras" },
      { ticker: "VALE3", name: "Vale" },
    ]),
  );
  const fetcher = vi.fn().mockResolvedValue(jsonResponse(analysis));
  vi.stubGlobal("fetch", fetcher);

  render(<StockAnalysisDashboard recentTickerScope="test-account" />);
  expect(await screen.findByText("Consultadas recentemente")).toBeTruthy();
  expect(fetcher).not.toHaveBeenCalled();
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: "Retomar análise de PETR4" }));

  expect(await screen.findByRole("heading", { name: "PETR4" })).toBeTruthy();
  expect(fetcher).toHaveBeenCalledWith("/api/analyses/stocks/PETR4");
});

it("ignores malformed recent ticker storage and keeps the search available", async () => {
  window.localStorage.setItem(recentScopeKey, "{");
  render(<StockAnalysisDashboard recentTickerScope="test-account" />);

  expect(await screen.findByLabelText("Pesquisar ação")).toBeTruthy();
  expect(screen.queryByText("Consultadas recentemente")).toBeNull();
});

it("ignores recent ticker storage that is not an array", async () => {
  window.localStorage.setItem(recentScopeKey, "null");
  render(<StockAnalysisDashboard recentTickerScope="test-account" />);

  expect(await screen.findByLabelText("Pesquisar ação")).toBeTruthy();
  expect(screen.queryByText("Consultadas recentemente")).toBeNull();
});

it("treats inaccessible recent ticker storage as empty", () => {
  const storageRead = vi
    .spyOn(Storage.prototype, "getItem")
    .mockImplementation(() => {
      throw new Error("Storage access denied");
    });

  render(<StockAnalysisDashboard recentTickerScope="test-account" />);

  expect(screen.getByLabelText("Pesquisar ação")).toBeTruthy();
  expect(screen.queryByText("Consultadas recentemente")).toBeNull();
  storageRead.mockRestore();
});

it("keeps the stock search available when browser storage is blocked", () => {
  const storageRead = vi
    .spyOn(Storage.prototype, "getItem")
    .mockImplementation(() => {
      throw new Error("Storage is unavailable");
    });

  render(<StockAnalysisDashboard recentTickerScope="test-account" />);

  expect(screen.getByLabelText("Pesquisar ação")).toBeTruthy();
  expect(screen.queryByText("Consultadas recentemente")).toBeNull();
  storageRead.mockRestore();
});

it("stores recent ticker metadata when the analysis has no logo", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(jsonResponse({ ...analysis, logoUrl: null })),
  );
  render(
    <StockAnalysisDashboard
      initialTicker="PETR4"
      recentTickerScope="test-account"
    />,
  );
  await screen.findByRole("heading", { name: "PETR4" });
  expect(
    JSON.parse(window.localStorage.getItem(recentScopeKey) ?? "[]")[0],
  ).toEqual({ ticker: "PETR4", name: "Petrobras" });
});

it("moves a newly consulted ticker to the front and keeps only five unique entries", async () => {
  window.localStorage.setItem(
    recentScopeKey,
    JSON.stringify([
      { ticker: "PETR4", name: "Old name" },
      { ticker: "VALE3", name: "Vale" },
      { ticker: "ITUB4", name: "Itaú" },
      { ticker: "BBDC4", name: "Bradesco" },
      { ticker: "ABEV3", name: "Ambev" },
    ]),
  );
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(analysis)));

  render(
    <StockAnalysisDashboard
      initialTicker="PETR4"
      recentTickerScope="test-account"
    />,
  );
  expect(
    await screen.findByRole("button", { name: "Data da cotação" }),
  ).toBeTruthy();

  const recent = JSON.parse(
    window.localStorage.getItem(recentScopeKey) ?? "[]",
  ) as Array<{ ticker: string; name: string }>;
  expect(recent).toHaveLength(5);
  expect(recent[0]).toEqual({
    ticker: "PETR4",
    name: "Petrobras",
    logoUrl: analysis.logoUrl,
  });
  expect(new Set(recent.map(({ ticker }) => ticker)).size).toBe(5);
});

it("does not show another account’s history or legacy history on this browser", () => {
  window.localStorage.setItem(
    "investlab:analyses:recent-tickers",
    JSON.stringify([{ ticker: "ITUB4", name: "Shared legacy" }]),
  );
  window.localStorage.setItem(
    recentScopeKey,
    JSON.stringify([{ ticker: "PETR4", name: "Petrobras" }]),
  );
  const first = render(
    <StockAnalysisDashboard recentTickerScope="test-account" />,
  );
  expect(
    screen.getByRole("button", { name: "Retomar análise de PETR4" }),
  ).toBeTruthy();
  expect(
    screen.queryByRole("button", { name: "Retomar análise de ITUB4" }),
  ).toBeNull();
  first.unmount();

  const second = render(
    <StockAnalysisDashboard recentTickerScope="other-account" />,
  );
  expect(screen.queryByText("Consultadas recentemente")).toBeNull();
  act(() => {
    const otherKey = "investlab:analyses:recent-tickers:other-account";
    window.localStorage.setItem(
      otherKey,
      JSON.stringify([{ ticker: "VALE3", name: "Vale" }]),
    );
    window.dispatchEvent(new StorageEvent("storage", { key: otherKey }));
  });
  expect(
    screen.getByRole("button", { name: "Retomar análise de VALE3" }),
  ).toBeTruthy();
  expect(
    screen.queryByRole("button", { name: "Retomar análise de PETR4" }),
  ).toBeNull();
  second.unmount();

  render(<StockAnalysisDashboard recentTickerScope="test-account" />);
  expect(
    screen.getByRole("button", { name: "Retomar análise de PETR4" }),
  ).toBeTruthy();
  expect(
    screen.queryByRole("button", { name: "Retomar análise de VALE3" }),
  ).toBeNull();
});

it("shows the annual fact reading and keeps statement detail collapsed", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      jsonResponse({
        ...analysis,
        fundamentals: [
          {
            ...analysis.fundamentals[0],
            referenceDate: "2024-12-31",
            revenue: "900000",
            netIncome: "80000",
            equity: null,
          },
          {
            ...analysis.fundamentals[0],
            referenceDate: "2025-12-31",
            revenue: "1000000",
            netIncome: "100000",
            equity: null,
          },
          analysis.fundamentals[1],
        ],
      }),
    ),
  );
  render(<StockAnalysisDashboard initialTicker="PETR4" />);

  expect(await screen.findByText("Lucro líquido do ano")).toBeTruthy();
  expect(screen.getByText("Receita anual")).toBeTruthy();
  expect(screen.getByText("Resultado positivo")).toBeTruthy();
  expect(
    screen.getByText(
      "Receita, lucro e patrimônio da empresa em cada ano disponível.",
    ),
  ).toBeTruthy();
  const charts = screen.getAllByTestId("annual-chart");
  expect(charts.map((chart) => chart.getAttribute("data-periods"))).toEqual([
    "2022,2023,2024,2025,2026",
    "2022,2023,2024,2025,2026",
    "2022,2023,2024,2025,2026",
  ]);
  expect(charts[2].getAttribute("data-equity")).toBe(",,,,550000");
  expect(charts[2].getAttribute("data-references")).toBe(",,,,2026-06-30");
  expect(
    screen.queryByRole("heading", { name: "Sobre os dados financeiros" }),
  ).toBeNull();
  expect(
    screen.queryByText(/P\/L e P\/VP usam o valor de mercado da BRAPI/),
  ).toBeNull();
  expect(screen.queryByText("Atualizações durante o ano")).toBeNull();
  await userEvent.setup().click(
    screen.getByRole("button", {
      name: /ver dados detalhados/i,
    }),
  );
  expect(document.body.textContent).not.toMatch(/\b(DFP|ITR|LTM)\b/);
  expect(
    await screen.findByRole("heading", { name: "Resultados anuais" }),
  ).toBeTruthy();
  expect(await screen.findByText("Atualizações durante o ano")).toBeTruthy();
  expect(
    screen.queryByRole("heading", { name: "Sobre os dados financeiros" }),
  ).toBeNull();
});

it("separates accumulated and isolated ITR periods and handles missing quote time", async () => {
  const currentInterim = {
    ...analysis.fundamentals[1],
    referenceDate: "2026-06-30",
    periodBasis: "year_to_date",
    exerciseOrder: "last",
  };
  const response = {
    ...analysis,
    priceUpdatedAt: "invalid timestamp",
    fundamentals: [
      ...analysis.fundamentals.slice(0, 1),
      currentInterim,
      {
        ...currentInterim,
        referenceDate: "2025-06-30",
        exerciseOrder: "previous",
      },
      {
        ...currentInterim,
        referenceDate: "2026-03-31",
        periodBasis: "quarterly",
        exerciseOrder: "last",
      },
      {
        ...currentInterim,
        referenceDate: "2025-03-31",
        periodBasis: "quarterly",
        exerciseOrder: "previous",
      },
      { ...currentInterim, isDerived: true },
    ],
  };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(response)));
  render(<StockAnalysisDashboard initialTicker="PETR4" />);

  await screen.findByRole("heading", { name: "PETR4" });
  expect(screen.queryByRole("button", { name: "Data da cotação" })).toBeNull();
  expect(screen.queryByText(/R\$\s*30,00/)).toBeNull();
  await userEvent.setup().click(
    screen.getByRole("button", {
      name: /ver dados detalhados/i,
    }),
  );
  expect(
    await screen.findByRole("heading", {
      name: "Resultados de cada trimestre",
    }),
  ).toBeTruthy();
  expect(screen.getByText("Receita acumulada no ano")).toBeTruthy();
  expect(screen.getByText("Receita do trimestre")).toBeTruthy();
  expect(
    screen.getByRole("heading", { name: "Resultados de cada trimestre" }),
  ).toBeTruthy();
  expect(screen.getAllByText(/Mesmo período do ano anterior até/)).toHaveLength(
    1,
  );
  expect(document.body.textContent).not.toMatch(/\b(DFP|ITR|LTM)\b/);
});

it("ignores a stale request rejection after a newer ticker has loaded", async () => {
  let rejectInitial!: (reason?: unknown) => void;
  const staleResponse = new Promise<Response>((_resolve, reject) => {
    rejectInitial = reject;
  });
  const fetcher = vi
    .fn()
    .mockImplementationOnce(() => staleResponse)
    .mockResolvedValueOnce(jsonResponse(analysis));
  vi.stubGlobal("fetch", fetcher);
  render(<StockAnalysisDashboard initialTicker={"PETR4"} />);
  await act(async () => {
    window.history.pushState({}, "", "/analises?ticker=VALE3");
    window.dispatchEvent(new PopStateEvent("popstate"));
    await Promise.resolve();
    await Promise.resolve();
  });
  await act(async () => {
    rejectInitial(new Error("stale request failed"));
    await Promise.resolve();
  });

  expect(await screen.findByText("Indicadores financeiros")).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
});

it.each([
  [2, "+2%", "text-status-success", "lucide-arrow-up-right"],
  [-2, "-2%", "text-status-danger", "lucide-arrow-down-right"],
  [0, "0%", "text-muted-foreground", "lucide-minus"],
])(
  "highlights daily change %s without expanding the asset header",
  async (changePercent, value, tone, icon) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ ...analysis, changePercent })),
    );
    render(<StockAnalysisDashboard initialTicker="PETR4" />);
    const change = await screen.findByLabelText(
      `Variação do dia: ${changePercent.toFixed(2)}%`,
    );
    expect(change.textContent).toContain(value);
    expect(change.className).toContain(tone);
    expect(change.querySelector(`.${icon}`)).toBeTruthy();
    expect(screen.queryByText("Ativo consultado")).toBeNull();
  },
);

it("does not request the stock API when the individual analysis is inactive", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  render(<StockAnalysisDashboard initialTicker="PETR4" active={false} />);
  await act(async () => {});
  expect(
    fetchMock.mock.calls.some(([path]) =>
      String(path).startsWith("/api/analyses/stocks/PETR4"),
    ),
  ).toBe(false);
});

it("pauses a scheduled history retry when the analysis is hidden", async () => {
  vi.useFakeTimers();
  const fetcher = vi.fn().mockResolvedValue(
    jsonResponse({
      ...analysis,
      history: [],
      historyStatus: "unavailable",
      historyFailure: { reason: "timeout" },
    }),
  );
  vi.stubGlobal("fetch", fetcher);
  const view = render(<StockAnalysisDashboard initialTicker="PETR4" active />);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(fetcher).toHaveBeenCalledTimes(1);
  view.rerender(
    <QueryClientWrapper>
      <StockAnalysisDashboard initialTicker="PETR4" active={false} />
    </QueryClientWrapper>,
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(2_000);
  });
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("combobox", { name: "Pesquisar ação" })).toBeNull();
});

it("does not refetch fundamentals after a pending refresh returns while the tab is hidden", async () => {
  let finish!: (response: Awaited<ReturnType<typeof jsonResponse>>) => void;
  const fetcher = vi.fn((url: RequestInfo | URL, init?: RequestInit) => {
    if (init?.method === "POST")
      return new Promise<Awaited<ReturnType<typeof jsonResponse>>>(
        (resolve) => {
          finish = resolve;
        },
      );
    return jsonResponse({
      ...analysis,
      fundamentalsRefresh: { status: "idle" },
    });
  });
  vi.stubGlobal("fetch", fetcher);
  const view = render(<StockAnalysisDashboard initialTicker="PETR4" active />);
  await waitFor(() =>
    expect(fetcher.mock.calls.some(([, init]) => init?.method === "POST")).toBe(
      true,
    ),
  );
  const calls = fetcher.mock.calls.length;
  view.rerender(
    <QueryClientWrapper>
      <StockAnalysisDashboard initialTicker="PETR4" active={false} />
    </QueryClientWrapper>,
  );
  await act(async () => finish(await jsonResponse({})));
  expect(fetcher).toHaveBeenCalledTimes(calls);
});

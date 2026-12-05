import { afterEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/admin/data-sources/batch/route";
import { ApplicationError } from "@/backend/errors/application-error";

const mock = vi.hoisted(() => ({
  cvm: vi.fn(),
  brapi: vi.fn(),
  role: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
}));
vi.mock("@/backend/controllers/stock-analysis.controller", () => ({
  stockAnalysisController: { refreshDueFundamentals: mock.cvm },
}));
vi.mock("@/backend/controllers/screener-market.controller", () => ({
  screenerMarketController: { refresh: mock.brapi },
}));
vi.mock("@/infrastructure/auth/authorization", () => ({
  requireRole: mock.role,
}));
vi.mock("@/infrastructure/logging/api-request", () => ({
  getApiRequestId: () => "fixture",
  withApiRequestLogging: (_method: string, _route: string, handler: unknown) =>
    handler,
}));
vi.mock("@/infrastructure/logging/logger", () => ({
  logger: { warn: mock.warn, error: mock.error },
}));
afterEach(() => vi.resetAllMocks());

const origin = "https://investlab.example.test";
const post = (headers: HeadersInit = { origin }) =>
  new Request(origin + "/api/admin/data-sources/batch", {
    method: "POST",
    headers,
  });

it("does not invoke any source for invalid origin, role or an unavailable authorization service", async () => {
  expect((await POST(post({}))).status).toBe(403);
  mock.role.mockRejectedValueOnce(new ApplicationError("Sem acesso.", 403));
  expect((await POST(post())).status).toBe(403);
  mock.role.mockRejectedValueOnce(new Error("do not expose"));
  const response = await POST(post());
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain("do not expose");
  expect(mock.cvm).not.toHaveBeenCalled();
  expect(mock.brapi).not.toHaveBeenCalled();
});

it("runs one batch per source and reports outstanding work independently", async () => {
  mock.cvm.mockResolvedValue({
    updatedIssuers: 1,
    attemptedIssuers: 2,
    remainingIssuers: 1,
  });
  mock.brapi.mockResolvedValue({
    updatedIssuers: 0,
    attemptedIssuers: 0,
    remainingIssuers: 0,
  });
  const response = await POST(post());
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(await response.json()).toMatchObject({
    cvm: { status: "checked", updated: 1, attempted: 2, hasPending: true },
    brapi: { status: "checked", updated: 0, attempted: 0, hasPending: false },
  });
  expect(mock.role).toHaveBeenCalledWith("ADMIN", expect.any(Headers));
  expect(mock.cvm).toHaveBeenCalledExactlyOnceWith("fixture");
  expect(mock.brapi).toHaveBeenCalledExactlyOnceWith("fixture");
});

it.each([
  [new ApplicationError("rate limit", 429), "limited"],
  [new ApplicationError("claimed", 409), "busy"],
  [new ApplicationError("do not expose", 502), "unavailable"],
  [new Error("do not expose"), "unavailable"],
] as const)(
  "keeps a failing source from blocking a good one",
  async (error, status) => {
    mock.cvm.mockRejectedValue(error);
    mock.brapi.mockResolvedValue({
      updatedIssuers: 2,
      attemptedIssuers: 2,
      remainingIssuers: 0,
    });
    const response = await POST(post());
    expect(await response.json()).toEqual({
      cvm: { status },
      brapi: { status: "checked", updated: 2, attempted: 2, hasPending: false },
      requestId: "fixture",
    });
  },
);

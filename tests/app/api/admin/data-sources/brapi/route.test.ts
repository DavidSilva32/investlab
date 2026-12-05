import { beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/admin/data-sources/brapi/route";
import { ApplicationError } from "@/backend/errors/application-error";

const mock = vi.hoisted(() => ({
  refresh: vi.fn(),
  status: vi.fn(),
  role: vi.fn(),
}));
vi.mock("@/backend/controllers/screener-market.controller", () => ({
  screenerMarketController: { refresh: mock.refresh },
}));
vi.mock("@/backend/repositories/data-source-refresh.repository", () => ({
  DataSourceRefreshRepository: class {
    getBrapiQuotesStatus = mock.status;
  },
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
  logger: { error: vi.fn() },
}));

const origin = "https://investlab.example.test";
const url = origin + "/api/admin/data-sources/brapi";
const post = (headers: HeadersInit = { origin }) =>
  new Request(url, { method: "POST", headers });

beforeEach(() => {
  vi.resetAllMocks();
  mock.role.mockResolvedValue({ role: "ADMIN" });
});

it("shows status only to administrators and starts an independent quote batch", async () => {
  mock.status.mockResolvedValue({ status: "RUNNING" });
  mock.refresh.mockResolvedValue({ attemptedIssuers: 3, updatedIssuers: 2 });
  expect(await (await GET(new Request(url))).json()).toMatchObject({
    source: { status: "RUNNING" },
  });
  const response = await POST(post());
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toMatchObject({
    attemptedIssuers: 3,
    updatedIssuers: 2,
  });
  expect(mock.refresh).toHaveBeenCalledWith("fixture");
  expect(mock.role).toHaveBeenCalledTimes(2);
});

it("does not access BRAPI for unsafe origins or missing admin permission", async () => {
  expect((await POST(post({}))).status).toBe(403);
  mock.role.mockRejectedValue(new ApplicationError("Sem acesso.", 403));
  expect((await POST(post())).status).toBe(403);
  expect((await GET(new Request(url))).status).toBe(403);
  expect(mock.refresh).not.toHaveBeenCalled();
  expect(mock.status).not.toHaveBeenCalled();
});

it("forwards Retry-After instead of retrying a rate-limited request", async () => {
  mock.refresh.mockRejectedValue(
    new ApplicationError("Limite da fonte.", 429, 121),
  );
  const response = await POST(post());
  expect(response.status).toBe(429);
  expect(response.headers.get("retry-after")).toBe("121");
  expect(mock.refresh).toHaveBeenCalledOnce();
});

it.each([new Error("private"), 17])(
  "keeps unexpected errors private",
  async (error) => {
    mock.status.mockRejectedValue(error);
    const response = await GET(new Request(url));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      message: "Não foi possível acessar a atualização da BRAPI.",
    });
  },
);

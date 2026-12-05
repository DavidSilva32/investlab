import { beforeEach, expect, it, vi } from "vitest";
import { ApplicationError } from "@/backend/errors/application-error";
import { GET, POST } from "@/app/api/admin/data-sources/cvm/route";

const mock = vi.hoisted(() => ({
  role: vi.fn(),
  auth: vi.fn(),
  after: vi.fn(),
  request: vi.fn(),
  status: vi.fn(),
}));

vi.mock("next/server", () => ({ after: mock.after }));
vi.mock("@/infrastructure/auth/authorization", () => ({
  requireRole: mock.role,
  getAuthenticatedUser: mock.auth,
}));
vi.mock("@/backend/services/stock-analysis.service", () => ({
  stockAnalysisService: {
    requestAdminFundamentalsRefreshByTicker: mock.request,
  },
}));
vi.mock("@/backend/repositories/data-source-refresh.repository", () => ({
  DataSourceRefreshRepository: class {
    getCvmStatementsStatus = mock.status;
  },
}));
vi.mock("@/backend/services/privacy-center.service", () => ({
  privacyCenterService: { hasAcceptedCurrentTerms: async () => true },
}));
vi.mock("@/infrastructure/logging/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    withContext: (_context: unknown, operation: () => unknown) => operation(),
  },
}));

const origin = "https://investlab.example.test";
const url = origin + "/api/admin/data-sources/cvm";
const running = { status: "running", retryAfter: null, errorCode: null };

function post(body: string, requestOrigin = origin) {
  return new Request(url, {
    method: "POST",
    headers: { origin: requestOrigin, "content-type": "application/json" },
    body,
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  mock.role.mockResolvedValue({ id: "fixture" });
  mock.auth.mockResolvedValue({ id: "fixture", role: "ADMIN" });
});

it("allows an admin to read source status without exposing a source lease", async () => {
  const source = {
    status: "COMPLETED",
    lastSucceededAt: "2026-12-04T13:00:00Z",
  };
  mock.status.mockResolvedValue(source);
  const response = await GET(new Request(url));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toMatchObject({ source });
  expect(mock.role).toHaveBeenCalledWith("ADMIN", expect.any(Headers));
});

it.each(["GET", "POST"] as const)(
  "blocks %s from users without admin permissions",
  async (method) => {
    mock.role.mockRejectedValueOnce(
      new ApplicationError("Acesso negado.", 403),
    );
    const response =
      method === "GET"
        ? await GET(new Request(url))
        : await POST(post('{"ticker":"BBSE3"}'));
    expect(response.status).toBe(403);
    expect(mock.request).not.toHaveBeenCalled();
    expect(mock.status).not.toHaveBeenCalled();
  },
);

it("rejects a different origin before reserving a run", async () => {
  const response = await POST(
    post('{"ticker":"BBSE3"}', "https://unrelated.example.test"),
  );
  expect(response.status).toBe(403);
  expect(mock.role).not.toHaveBeenCalled();
  expect(mock.request).not.toHaveBeenCalled();
});

it.each(["{", '{"ticker":"BBSE3","cnpj":"not-accepted"}'])(
  "requires only the issuer code in valid JSON",
  async (body) => {
    const response = await POST(post(body));
    expect(response.status).toBe(400);
    expect(mock.request).not.toHaveBeenCalled();
  },
);

it("returns accepted only after admission and defers the work", async () => {
  const run = vi.fn();
  mock.request.mockResolvedValue({ run, sourceBusy: false, state: running });
  const response = await POST(post('{"ticker":"  bbse3  "}'));
  expect(response.status).toBe(202);
  expect(await response.json()).toMatchObject({ state: running });
  expect(mock.request).toHaveBeenCalledWith("bbse3", expect.any(String));
  expect(mock.after).toHaveBeenCalledExactlyOnceWith(run);
  expect(run).not.toHaveBeenCalled();
});

it.each([true, false])(
  "does not defer a refused update (source busy: %s)",
  async (sourceBusy) => {
    mock.request.mockResolvedValue({ run: null, sourceBusy, state: running });
    const response = await POST(post('{"ticker":"BBSE3"}'));
    expect(response.status).toBe(409);
    const body = await response.json();
    expect(body.message).toMatch(
      sourceBusy ? /CVM já está/ : /recente ou em andamento/,
    );
    expect(mock.after).not.toHaveBeenCalled();
  },
);

it.each([new Error("internal only"), 17])(
  "returns a generic message for unexpected problems",
  async (error) => {
    mock.status.mockRejectedValue(error);
    const response = await GET(new Request(url));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      message: "Não foi possível acessar a atualização da CVM.",
    });
  },
);

it("returns the active source restriction and its Retry-After header", async () => {
  mock.request.mockResolvedValue({
    run: null,
    sourceBusy: true,
    state: running,
  });
  mock.status.mockResolvedValueOnce({
    retryAfter: new Date(Date.now() + 77000),
  });
  const response = await POST(post('{"ticker":"BBSE3"}'));
  expect(response.status).toBe(429);
  expect(response.headers.get("retry-after")).toBe("77");
  expect(mock.after).not.toHaveBeenCalled();
  mock.status.mockResolvedValueOnce({
    retryAfter: new Date(Date.now() - 1000),
  });
  expect((await POST(post('{"ticker":"BBSE3"}'))).status).toBe(409);
});

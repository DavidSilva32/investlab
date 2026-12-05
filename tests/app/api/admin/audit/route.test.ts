import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/admin/audit/route";
import { ApplicationError } from "@/backend/errors/application-error";

const mock = vi.hoisted(() => ({ list: vi.fn(), role: vi.fn() }));
vi.mock("@/backend/repositories/admin-audit.repository", () => ({
  adminAuditRepository: { list: mock.list },
}));
vi.mock("@/infrastructure/auth/authorization", () => ({
  requireRole: mock.role,
}));
vi.mock("@/infrastructure/logging/api-request", () => ({
  getApiRequestId: () => "audit-fixture",
  withApiRequestLogging: (_method: string, _route: string, handler: unknown) =>
    handler,
}));
vi.mock("@/infrastructure/logging/logger", () => ({
  logger: { error: vi.fn() },
}));

const url = "https://investlab.example.test/api/admin/audit";
beforeEach(() => {
  vi.resetAllMocks();
  mock.role.mockResolvedValue({ role: "ADMIN" });
  mock.list.mockResolvedValue({ events: [], hasMore: false });
});

it("allows an admin to read a date range in Brasília time", async () => {
  const response = await GET(
    new Request(
      url +
        "?from=2026-12-01&through=2026-12-05&action=ACCOUNT_UPDATED&actor=fixture",
    ),
  );
  expect(mock.role).toHaveBeenCalledWith("ADMIN", expect.any(Headers));
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toMatchObject({
    events: [],
    retentionDays: 90,
  });
  expect(mock.list).toHaveBeenCalledExactlyOnceWith({
    from: new Date("2026-12-01T03:00:00Z"),
    until: new Date("2026-12-06T03:00:00Z"),
    action: "ACCOUNT_UPDATED",
    actorId: "fixture",
  });
  await GET(new Request(url));
  expect(mock.list).toHaveBeenLastCalledWith({
    from: undefined,
    until: undefined,
    action: undefined,
    actorId: undefined,
  });
});

it.each([
  "?from=2026-12-08&through=2026-12-05",
  "?action=UNKNOWN",
  "?from=2026-02-31",
])("rejects wrong filters without reading the audit table", async (suffix) => {
  expect((await GET(new Request(url + suffix))).status).toBe(400);
  expect(mock.list).not.toHaveBeenCalled();
});

it("does not expose events without administrator permission", async () => {
  mock.role.mockRejectedValueOnce(
    new ApplicationError("Acesso não autorizado.", 403),
  );
  expect((await GET(new Request(url))).status).toBe(403);
  expect(mock.list).not.toHaveBeenCalled();
});
it.each([new Error("internal cross-request"), 17])(
  "returns a safe response for unexpected errors",
  async (error) => {
    mock.list.mockRejectedValue(error);
    const response = await GET(new Request(url));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      message: "Não foi possível abrir a auditoria.",
    });
  },
);

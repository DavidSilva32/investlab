vi.mock("@/backend/services/privacy-center.service", () => ({
  privacyCenterService: { hasAcceptedCurrentTerms: vi.fn(async () => true) },
}));

vi.mock("@/infrastructure/auth/authorization", () => ({
  getAuthenticatedUser: vi.fn(async () => ({ id: "owner-1", role: "ADMIN" })),
  isLegacyPortfolioOwner: vi.fn(async () => true),
}));
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ status: vi.fn(), error: vi.fn() }));
vi.mock("@/backend/controllers/screener-market.controller", () => ({
  screenerMarketController: { status: mocks.status },
}));
vi.mock("@/infrastructure/logging/logger", () => ({
  logger: {
    error: mocks.error,
    info: vi.fn(),
    withContext: (_context: unknown, operation: () => unknown) => operation(),
  },
}));
import { getAuthenticatedUser } from "@/infrastructure/auth/authorization";
import { GET } from "@/app/api/settings/market-data/route";

describe("GET /api/settings/market-data", () => {
  beforeEach(() => {
    mocks.status.mockReset();
    mocks.error.mockReset();
  });
  it("returns separate quote and refresh timestamps without caching", async () => {
    const lastSuccessfulCompletedAt = "2026-09-22T10:02:30.000Z";
    mocks.status.mockResolvedValue({
      latestQuote: null,
      latestRun: null,
      lastSuccessfulCompletedAt,
    });
    const response = await GET(
      new Request("http://localhost/api/settings/market-data", {
        headers: { "x-request-id": "market-id" },
      }),
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      latestQuote: null,
      latestRun: null,
      lastSuccessfulCompletedAt,
      requestId: "market-id",
    });
  });
  it.each([
    [null, 401],
    [{ id: "owner-1", role: "USER" }, 403],
  ] as const)(
    "does not read market status without an administrator session",
    async (user, code) => {
      vi.mocked(getAuthenticatedUser).mockResolvedValueOnce(
        user as Awaited<ReturnType<typeof getAuthenticatedUser>>,
      );
      const response = await GET(
        new Request("http://localhost/api/settings/market-data"),
      );
      expect(response.status).toBe(code);
      expect(mocks.status).not.toHaveBeenCalled();
    },
  );

  it("returns a generic error for a failed lookup", async () => {
    mocks.status.mockRejectedValue(new Error("private detail"));
    const response = await GET(
      new Request("http://localhost/api/settings/market-data"),
    );
    expect(response.status).toBe(500);
    expect((await response.json()).message).toBe(
      "Não foi possível consultar o estado dos dados de mercado.",
    );
    expect(JSON.stringify(mocks.error.mock.calls)).not.toContain(
      "private detail",
    );
  });
  it("logs unknown values without exposing their contents", async () => {
    mocks.status.mockRejectedValue("private non-error value");
    const response = await GET(
      new Request("http://localhost/api/settings/market-data"),
    );
    expect(response.status).toBe(500);
    expect(JSON.stringify(mocks.error.mock.calls)).not.toContain(
      "private non-error value",
    );
  });
});

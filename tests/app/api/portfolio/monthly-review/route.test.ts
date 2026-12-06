vi.mock("@/backend/services/privacy-center.service", () => ({
  privacyCenterService: { hasAcceptedCurrentTerms: vi.fn(async () => true) },
}));

vi.mock("@/infrastructure/auth/authorization", () => ({
  getAuthenticatedUser: mocks.user,
  isLegacyPortfolioOwner: vi.fn(async () => true),
}));
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  monthlyReview: vi.fn(),
  user: vi.fn(async (): Promise<{ id: string; role: string } | null> => ({
    id: "owner-1",
    role: "ADMIN",
  })),
  confirm: vi.fn(),
  available: vi.fn(() => true),
  supportCookie: vi.fn((headers?: Headers) => headers?.has("cookie") ?? false),
  activeSupport: vi.fn(),
  logger: {
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    withContext: (_context: unknown, operation: () => unknown) => operation(),
  },
}));
vi.mock("@/backend/controllers/portfolio.controller", () => ({
  portfolioController: { monthlyReview: mocks.monthlyReview },
}));
vi.mock("@/infrastructure/logging/logger", () => ({ logger: mocks.logger }));
vi.mock(
  "@/backend/repositories/portfolio-wealth-confirmation.repository",
  () => ({
    confirmWealthReview: mocks.confirm,
  }),
);
vi.mock("@/backend/repositories/reserve-achievement.repository", () => ({
  achievementsAvailable: mocks.available,
}));
vi.mock("@/backend/services/admin-support-view.service", () => ({
  ADMIN_SUPPORT_VIEW_COOKIE: "test_support",
  hasAdminSupportViewCookie: mocks.supportCookie,
  readAdminSupportViewToken: () => "synthetic-token",
  adminSupportViewService: { getActive: mocks.activeSupport },
}));
vi.mock("@/infrastructure/auth/data-owner-context", async (load) => {
  const real =
    await load<typeof import("@/infrastructure/auth/data-owner-context")>();
  return { ...real, getDataOwnerId: vi.fn(real.getDataOwnerId) };
});

import { ApplicationError } from "@/backend/errors/application-error";
import { GET, POST } from "@/app/api/portfolio/monthly-review/route";
import { getDataOwnerId } from "@/infrastructure/auth/data-owner-context";

describe("monthly portfolio review route", () => {
  it("delegates the request id and returns the review", async () => {
    mocks.monthlyReview.mockResolvedValueOnce(
      Response.json({ selectedPeriod: "2026-09" }),
    );
    const response = await GET(
      new Request("http://localhost/api/portfolio/monthly-review", {
        headers: { "x-request-id": "review-1" },
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("x-request-id")).toBe("review-1");
    expect(mocks.monthlyReview).toHaveBeenCalledWith(
      expect.any(Request),
      "review-1",
    );
  });

  it("preserves application errors and hides unexpected errors", async () => {
    mocks.monthlyReview
      .mockRejectedValueOnce(new ApplicationError("Mês inválido.", 400))
      .mockRejectedValueOnce(new Error("database details"));

    const invalid = await GET(new Request("http://localhost?period=2026-13"));
    expect(invalid.status).toBe(400);
    await expect(invalid.json()).resolves.toEqual({ message: "Mês inválido." });

    const failed = await GET(new Request("http://localhost"));
    expect(failed.status).toBe(500);
    await expect(failed.json()).resolves.toEqual({
      message: "Não foi possível consultar os fechamentos da carteira.",
    });
    expect(mocks.logger.error).toHaveBeenCalledTimes(2);
  });
});

describe("monthly portfolio confirmation route", () => {
  const revision = "a".repeat(64);
  const valid = { period: "2026-11", revision, attestation: "none-known" };
  const request = (
    body: unknown = valid,
    {
      owner = "owner-1",
      cookie,
      raw = false,
    }: {
      owner?: string;
      cookie?: string;
      raw?: boolean;
    } = {},
  ) =>
    new Request("http://localhost/api/portfolio/monthly-review", {
      method: "POST",
      headers: {
        "x-request-id": "confirmation-1",
        "x-portfolio-expected-owner": owner,
        "content-type": "application/json",
        ...(cookie ? { cookie } : {}),
      },
      body: raw ? String(body) : JSON.stringify(body),
    });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.available.mockReturnValue(true);
    mocks.user.mockResolvedValue({ id: "owner-1", role: "ADMIN" });
    mocks.activeSupport.mockResolvedValue({ targetUserId: "target-owner" });
  });

  it("verifies only the authenticated owner's revision and returns no-store", async () => {
    mocks.confirm.mockImplementationOnce(async () => {
      expect(getDataOwnerId()).toBe("owner-1");
      return { status: "confirmed", earned: true };
    });
    const result = await POST(request());
    expect(mocks.confirm).toHaveBeenCalledExactlyOnceWith(
      "2026-11",
      revision,
      "confirmation-1",
    );
    expect(result.status).toBe(200);
    expect(result.headers.get("cache-control")).toBe("no-store");
    expect(result.headers.get("x-request-id")).toBe("confirmation-1");
    await expect(result.json()).resolves.toEqual({
      status: "confirmed",
      earned: true,
    });
    expect(getDataOwnerId()).toBeNull();
  });

  it("blocks unauthenticated and actual support sessions before invoking the repository", async () => {
    mocks.user.mockResolvedValueOnce(null);
    expect((await POST(request())).status).toBe(401);
    const support = await POST(
      request(valid, {
        cookie: "test_support=synthetic-token",
        owner: "target-owner",
      }),
    );
    expect(support.status).toBe(403);
    expect(support.headers.get("cache-control")).toBe("no-store");
    expect(mocks.activeSupport).toHaveBeenCalledExactlyOnceWith(
      "synthetic-token",
      "owner-1",
    );
    expect(mocks.confirm).not.toHaveBeenCalled();
  });

  it("requires the feature, matches the expected owner, and guards missing or support context in the handler", async () => {
    mocks.available.mockReturnValueOnce(false);
    expect((await POST(request())).status).toBe(403);
    expect((await POST(request(valid, { owner: "someone-else" }))).status).toBe(
      403,
    );

    // The wrapper normally supplies these protections; model losing a context
    // or seeing a support cookie at the handler boundary to verify fail-closed.
    vi.mocked(getDataOwnerId).mockReturnValueOnce(null);
    expect((await POST(request())).status).toBe(403);
    mocks.supportCookie.mockReturnValueOnce(false).mockReturnValueOnce(true);
    expect((await POST(request())).status).toBe(403);
    expect(mocks.confirm).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON and untrusted or invalid attestation fields", async () => {
    const invalidBodies = [
      request("{", { raw: true }),
      request({ ...valid, period: "2026-13" }),
      request({ ...valid, revision: "untrusted" }),
      request({ ...valid, attestation: "has-outside" }),
      request({ ...valid, owner: "someone-else" }),
    ];
    for (const invalid of invalidBodies) {
      const response = await POST(invalid);
      expect(response.status).toBe(400);
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
    expect(mocks.confirm).not.toHaveBeenCalled();
  });

  it("asks to refresh an obsolete or unproved revision without exposing evidence", async () => {
    mocks.confirm.mockResolvedValueOnce(null);
    const response = await POST(request());
    expect(response.status).toBe(409);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      message:
        "Não há evidência suficiente ou o fechamento mudou. Revise as fontes.",
    });
  });

  it("does not expose unexpected database errors", async () => {
    mocks.confirm.mockRejectedValueOnce(
      new Error("synthetic internal details"),
    );
    const response = await POST(request());
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      message: "Não foi possível verificar agora. Tente novamente.",
    });
  });
});

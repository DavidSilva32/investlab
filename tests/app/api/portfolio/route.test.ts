vi.mock("@/backend/services/privacy-center.service", () => ({
  privacyCenterService: { hasAcceptedCurrentTerms: vi.fn(async () => true) },
}));

vi.mock("@/infrastructure/auth/authorization", () => ({
  getAuthenticatedUser: vi.fn(async () => ({ id: "owner-1", role: "ADMIN" })),
  isLegacyPortfolioOwner: vi.fn(async () => true),
}));
import { describe, expect, it, vi } from "vitest";
const controller = vi.hoisted(() => ({ overview: vi.fn() }));
const logger = vi.hoisted(() => ({
  error: vi.fn(),
  info: vi.fn(),
  withContext: (_context: unknown, operation: () => unknown) => operation(),
}));
vi.mock("@/backend/controllers/portfolio.controller", () => ({
  portfolioController: controller,
}));
vi.mock("@/infrastructure/logging/logger", () => ({ logger }));
import { GET } from "@/app/api/portfolio/route";
describe("portfolio route", () => {
  it("delegates the request id and hides failures", async () => {
    controller.overview
      .mockResolvedValueOnce(Response.json({ positions: [] }))
      .mockRejectedValueOnce(new Error("db"));
    expect(
      (
        await GET(
          new Request("http://test", { headers: { "x-request-id": "r1" } }),
        )
      ).status,
    ).toBe(200);
    expect(controller.overview).toHaveBeenCalledWith("r1");
    expect((await GET(new Request("http://test"))).status).toBe(500);
    expect(logger.error).toHaveBeenCalled();
  });
});

it("denies serving an overview when the expected owner has changed", async () => {
  controller.overview.mockClear();
  const denied = await GET(
    new Request("http://test", {
      headers: { "x-portfolio-expected-owner": "stale-owner" },
    }),
  );
  expect(denied.status).toBe(403);
  expect(denied.headers.get("cache-control")).toBe("no-store");
  expect(controller.overview).not.toHaveBeenCalled();

  controller.overview.mockResolvedValueOnce(Response.json({ positions: [] }));
  const accepted = await GET(
    new Request("http://test", {
      headers: {
        "x-portfolio-expected-owner": "owner-1",
        "x-request-id": "owned-review",
      },
    }),
  );
  expect(accepted.status).toBe(200);
  expect(controller.overview).toHaveBeenCalledExactlyOnceWith("owned-review");
});

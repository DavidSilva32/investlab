import { beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  active: vi.fn(),
  owner: vi.fn(),
  verify: vi.fn(),
}));
vi.mock("@/backend/repositories/reserve-achievement.repository", () => ({
  achievementsAvailable: mock.active,
}));
vi.mock("@/backend/repositories/reserve-verified-award.repository", () => ({
  reserveVerifiedAwardRepository: { verify: mock.verify },
}));
vi.mock("@/infrastructure/auth/data-owner-context", () => ({
  getDataOwnerId: mock.owner,
}));
vi.mock("@/infrastructure/logging/api-request", () => ({
  withApiRequestLogging: (_method: string, _path: string, handler: unknown) =>
    handler,
}));
import { POST } from "@/app/api/portfolio/achievements/reserve/route";
const request = (owner?: string) =>
  new Request("http://localhost/api/portfolio/achievements/reserve", {
    method: "POST",
    headers: owner ? { "x-portfolio-expected-owner": owner } : {},
  });

beforeEach(() => {
  vi.resetAllMocks();
  mock.active.mockReturnValue(true);
  mock.owner.mockReturnValue("fixture");
});

it("is disabled outside the development prototype and rejects missing or mismatched owner", async () => {
  mock.active.mockReturnValueOnce(false);
  expect((await POST(request())).status).toBe(404);
  mock.owner.mockReturnValueOnce(null);
  expect((await POST(request("fixture"))).status).toBe(403);
  expect((await POST(request("other"))).status).toBe(403);
  expect(mock.verify).not.toHaveBeenCalled();
});

it("returns only a private status, and sanitizes database failures", async () => {
  mock.verify
    .mockResolvedValueOnce({ status: "earned" })
    .mockRejectedValueOnce(new Error("secret database details"));
  const response = await POST(request("fixture"));
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  await expect(response.json()).resolves.toEqual({ status: "earned" });
  const failed = await POST(request("fixture"));
  expect(failed.status).toBe(503);
  expect(await failed.text()).not.toContain("secret");
});

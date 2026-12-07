import { beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  enabled: vi.fn(),
  owner: vi.fn(),
  reserve: vi.fn(),
  wealth: vi.fn(),
}));

vi.mock(
  "@/backend/repositories/portfolio-wealth-confirmation.repository",
  () => ({
    reconcileExistingWealthReviewForAchievements: mock.wealth,
  }),
);
vi.mock("@/backend/repositories/reserve-achievement.repository", () => ({
  achievementsAvailable: mock.enabled,
}));
vi.mock("@/backend/repositories/reserve-verified-award.repository", () => ({
  reserveVerifiedAwardRepository: { verify: mock.reserve },
}));
vi.mock("@/infrastructure/auth/data-owner-context", () => ({
  getDataOwnerId: mock.owner,
}));
vi.mock("@/infrastructure/logging/api-request", () => ({
  withApiRequestLogging: (_method: string, _path: string, handler: unknown) =>
    handler,
}));

import { POST } from "@/app/api/portfolio/achievements/evaluate/route";

function request(owner = "fictional-owner") {
  return new Request("http://localhost/api/portfolio/achievements/evaluate", {
    method: "POST",
    headers: { "x-portfolio-expected-owner": owner },
    body: JSON.stringify({ amount: 8000000, scope: "invented" }),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mock.enabled.mockReturnValue(true);
  mock.owner.mockReturnValue("fictional-owner");
  mock.reserve.mockResolvedValue({ status: "balance-unavailable" });
  mock.wealth.mockResolvedValue({ earned: false });
});

it("requires enabled authenticated exact owner before evaluating either award", async () => {
  mock.enabled.mockReturnValueOnce(false);
  expect((await POST(request())).status).toBe(404);
  mock.owner.mockReturnValueOnce(null);
  expect((await POST(request())).status).toBe(403);
  expect((await POST(request("other-owner"))).status).toBe(403);
  expect(mock.reserve).not.toHaveBeenCalled();
  expect(mock.wealth).not.toHaveBeenCalled();
});

it("does not turn a stale reserve balance without coherent historic proof or 80k with a missing valuation into proof", async () => {
  const response = await POST(request());
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  await expect(response.json()).resolves.toEqual({ earned: false });
  expect(mock.reserve).toHaveBeenCalledExactlyOnceWith();
  expect(mock.wealth).toHaveBeenCalledExactlyOnceWith("fictional-owner");
});

it.each([
  ["reserve succeeds", { status: "earned" }, null, true],
  ["wealth succeeds", null, { earned: true }, true],
  ["reserve fails", null, { earned: false }, false],
  ["wealth fails", { status: "expenses-unverified" }, null, false],
] as const)(
  "handles independent evaluation: %s",
  async (_name, reserve, wealth, earned) => {
    if (reserve) mock.reserve.mockResolvedValueOnce(reserve);
    else
      mock.reserve.mockRejectedValueOnce(
        Error("private reserve evaluation failure"),
      );
    if (wealth) mock.wealth.mockResolvedValueOnce(wealth);
    else
      mock.wealth.mockRejectedValueOnce(
        Error("private wealth evaluation failure"),
      );
    const result = await POST(request());
    expect(result.status).toBe(earned ? 200 : 503);
    await expect(result.json()).resolves.toEqual({ earned });
  },
);

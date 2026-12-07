import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDataOwnerId } from "@/infrastructure/auth/data-owner-context";
import { GET as GET_COLLECTION } from "@/app/api/portfolio/achievements/collection/route";
import { GET, PATCH, POST } from "@/app/api/portfolio/achievements/route";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  terms: vi.fn(),
  supportView: vi.fn(),
  status: vi.fn(),
  collection: vi.fn(),
  wealth: vi.fn(),
  reserveProgress: vi.fn(),
  claim: vi.fn(),
  chooseFrame: vi.fn(),
  available: vi.fn(),
}));
vi.mock("@/infrastructure/auth/authorization", () => ({
  getAuthenticatedUser: mocks.user,
}));
vi.mock("@/backend/services/privacy-center.service", () => ({
  privacyCenterService: { hasAcceptedCurrentTerms: mocks.terms },
}));
vi.mock("@/backend/services/admin-support-view.service", () => ({
  ADMIN_SUPPORT_VIEW_COOKIE: "support",
  readAdminSupportViewToken: (headers: Headers) => headers?.get("cookie"),
  hasAdminSupportViewCookie: (headers: Headers) =>
    Boolean(headers?.get("cookie")),
  adminSupportViewService: { getActive: mocks.supportView },
}));
vi.mock("@/backend/repositories/reserve-achievement.repository", () => ({
  achievementsAvailable: mocks.available,
  reserveAchievementRepository: mocks,
}));

vi.mock(
  "@/backend/repositories/portfolio-wealth-confirmation.repository",
  () => ({
    readRecordedWealthProgress: mocks.wealth,
  }),
);
vi.mock("@/backend/repositories/reserve-verified-award.repository", () => ({
  reserveVerifiedAwardRepository: { readProgress: mocks.reserveProgress },
}));

const deliveryKey = "e46ac49e-e7cc-4b77-ac14-2dc49cd079b8";
function request(method: string, body?: object, cookie?: string) {
  return new Request("http://localhost/api/portfolio/achievements", {
    method,
    body: body && JSON.stringify(body),
    headers: {
      ...(cookie ? { cookie } : {}),
      "content-type": "application/json",
    },
  });
}

describe("account-owned achievements API", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.user.mockResolvedValue({ id: "own-account", role: "USER" });
    mocks.terms.mockResolvedValue(true);
    mocks.available.mockReturnValue(true);
    mocks.wealth.mockImplementation(async (owner) => {
      expect(owner).toBe("own-account");
      expect(getDataOwnerId()).toBe("own-account");
      return 4_000_000n;
    });
    mocks.reserveProgress.mockImplementation(async () => {
      expect(getDataOwnerId()).toBe("own-account");
      return 72;
    });
    mocks.status.mockImplementation(() => {
      expect(getDataOwnerId()).toBe("own-account");
      return { earned: true, pending: true, frameEnabled: false };
    });
    mocks.claim.mockImplementation(() => {
      expect(getDataOwnerId()).toBe("own-account");
      return {
        achievement: "reserve-lighthouse",
        recognition: "first-verified",
      };
    });
    mocks.chooseFrame.mockResolvedValue({ frameEnabled: true });
  });

  it("blocks anonymous users, invalid terms and valid support inspection without consulting a badge", async () => {
    mocks.user.mockResolvedValueOnce(null);
    expect((await GET(request("GET"))).status).toBe(401);
    mocks.terms.mockResolvedValueOnce(false);
    expect((await GET(request("GET"))).status).toBe(428);
    mocks.user.mockResolvedValueOnce({ id: "own-account", role: "ADMIN" });
    mocks.supportView.mockResolvedValueOnce({
      targetUserId: "another-account",
    });
    expect(
      (await GET(request("GET", undefined, "support=session"))).status,
    ).toBe(403);
    mocks.user.mockResolvedValueOnce({ id: "own-account", role: "ADMIN" });
    mocks.supportView.mockResolvedValueOnce({
      targetUserId: "another-account",
    });
    expect(
      (await POST(request("POST", { deliveryKey }, "support=session"))).status,
    ).toBe(403);
    expect(mocks.status).not.toHaveBeenCalled();
    expect(mocks.claim).not.toHaveBeenCalled();
  });

  it("returns only the authenticated owner's safe collection and never a support target", async () => {
    const items = [
      {
        code: "first-month-reviewed",
        earnedAt: "2026-12-06T06:00:00.000Z",
        recognition: "first-verified",
      },
    ];
    mocks.collection.mockImplementation(() => {
      expect(getDataOwnerId()).toBe("own-account");
      return items;
    });
    const response = await GET_COLLECTION(request("GET"));
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      items,
      progress: {
        "reserve-lighthouse": 72,
        "wealth-10000": 100,
        "wealth-50000": 80,
        "wealth-100000": 40,
      },
    });
    mocks.user.mockResolvedValueOnce({ id: "own-account", role: "ADMIN" });
    mocks.supportView.mockResolvedValueOnce({
      targetUserId: "another-account",
    });
    expect(
      (await GET_COLLECTION(request("GET", undefined, "support=session")))
        .status,
    ).toBe(403);
    mocks.available.mockReturnValue(false);
    await expect(
      (await GET_COLLECTION(request("GET"))).json(),
    ).resolves.toEqual({ items: [], progress: {} });
    expect(mocks.collection).toHaveBeenCalledOnce();
    expect(mocks.wealth).toHaveBeenCalledOnce();
    expect(mocks.reserveProgress).toHaveBeenCalledOnce();
  });

  it("returns private status and claims only for the owner from the validated session", async () => {
    const response = await GET(request("GET"));
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      earned: true,
      pending: true,
      frameEnabled: false,
    });
    const claim = await POST(request("POST", { deliveryKey }));
    expect(claim.headers.get("cache-control")).toBe("no-store");
    await expect(claim.json()).resolves.toEqual({
      achievement: "reserve-lighthouse",
      recognition: "first-verified",
    });
    expect(mocks.claim).toHaveBeenCalledWith(deliveryKey);
    expect(getDataOwnerId()).toBeNull();
  });

  it("rejects a malformed claim, identity from the browser or a non-boolean frame selection", async () => {
    expect(
      (await POST(request("POST", { deliveryKey: "invalid" }))).status,
    ).toBe(400);
    expect(
      (await POST(request("POST", { deliveryKey, userId: "other" }))).status,
    ).toBe(400);
    expect(
      (await PATCH(request("PATCH", { frameEnabled: "true" }))).status,
    ).toBe(400);
    expect(mocks.claim).not.toHaveBeenCalled();
    expect(mocks.chooseFrame).not.toHaveBeenCalled();
  });

  it("handles a malformed JSON body without exposing an internal error", async () => {
    const invalid = (method: string) =>
      new Request("http://localhost/api/portfolio/achievements", {
        method,
        body: "{",
        headers: { "content-type": "application/json" },
      });
    expect((await POST(invalid("POST"))).status).toBe(400);
    expect((await PATCH(invalid("PATCH"))).status).toBe(400);
    expect(mocks.claim).not.toHaveBeenCalled();
    expect(mocks.chooseFrame).not.toHaveBeenCalled();
  });

  it("uses private preferences only for an earned badge", async () => {
    await expect(
      (await PATCH(request("PATCH", { frameEnabled: true }))).json(),
    ).resolves.toEqual({ frameEnabled: true });
    expect(mocks.chooseFrame).toHaveBeenCalledWith(true);
    mocks.chooseFrame.mockResolvedValueOnce(null);
    expect(
      (await PATCH(request("PATCH", { frameEnabled: false }))).status,
    ).toBe(404);
  });

  it("keeps the feature inert in preview even when a runtime database is configured", async () => {
    mocks.available.mockReturnValue(false);
    await expect((await GET(request("GET"))).json()).resolves.toEqual({
      earned: false,
      pending: false,
      frameEnabled: false,
    });
    await expect(
      (await POST(request("POST", { deliveryKey }))).json(),
    ).resolves.toEqual({ achievement: null });
    expect((await PATCH(request("PATCH", { frameEnabled: true }))).status).toBe(
      404,
    );
    expect(mocks.status).not.toHaveBeenCalled();
    expect(mocks.claim).not.toHaveBeenCalled();
    expect(mocks.chooseFrame).not.toHaveBeenCalled();
  });
});

it("represents optional proof failures as unknown and skips proof reads for already earned goals", async () => {
  vi.resetAllMocks();
  mocks.user.mockResolvedValue({ id: "own-account", role: "USER" });
  mocks.terms.mockResolvedValue(true);
  mocks.available.mockReturnValue(true);
  mocks.collection.mockResolvedValueOnce([]);
  mocks.wealth.mockRejectedValueOnce(new Error("internal wealth error"));
  mocks.reserveProgress.mockRejectedValueOnce(
    new Error("internal reserve error"),
  );
  await expect((await GET_COLLECTION(request("GET"))).json()).resolves.toEqual({
    items: [],
    progress: {
      "reserve-lighthouse": null,
      "wealth-10000": null,
      "wealth-50000": null,
      "wealth-100000": null,
    },
  });
  const codes = [
    "reserve-lighthouse",
    "wealth-10000",
    "wealth-50000",
    "wealth-100000",
  ];
  const items = codes.map((code) => ({
    code,
    earnedAt: "2026-12-04T12:00:00Z",
  }));
  mocks.collection.mockResolvedValueOnce(items);
  await expect((await GET_COLLECTION(request("GET"))).json()).resolves.toEqual({
    items,
    progress: {},
  });
  expect(mocks.wealth).toHaveBeenCalledOnce();
  expect(mocks.reserveProgress).toHaveBeenCalledOnce();
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDataOwnerId } from "@/infrastructure/auth/data-owner-context";
import {
  GET as GETScope,
  POST as POSTScope,
} from "@/app/api/finance-review/source-scope/route";
import { GET, POST } from "@/app/api/finance-review/route";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  terms: vi.fn(),
  support: vi.fn(),
  active: vi.fn(),
  status: vi.fn(),
  loadSources: vi.fn(),
  declareSources: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock("@/infrastructure/auth/authorization", () => ({
  getAuthenticatedUser: mocks.user,
}));
vi.mock("@/backend/services/privacy-center.service", () => ({
  privacyCenterService: { hasAcceptedCurrentTerms: mocks.terms },
}));
vi.mock("@/backend/services/admin-support-view.service", () => ({
  ADMIN_SUPPORT_VIEW_COOKIE: "support",
  hasAdminSupportViewCookie: (h: Headers) => h?.has("cookie"),
  readAdminSupportViewToken: (h: Headers) => h?.get("cookie"),
  adminSupportViewService: { getActive: mocks.support },
}));
vi.mock("@/backend/repositories/reserve-achievement.repository", () => ({
  achievementsAvailable: mocks.active,
}));
vi.mock("@/backend/repositories/financial-month-review.repository", () => ({
  financialMonthReviewRepository: mocks,
}));
vi.mock("@/backend/repositories/financial-source-scope.repository", () => ({
  loadFinancialSourceScope: mocks.loadSources,
  declareFinancialSourceScope: mocks.declareSources,
}));
const url = "http://localhost/api/finance-review";
function formRequest(isFile = true) {
  const data = new FormData();
  data.set("month", "2026-11");
  data.set("account", "Conta fictícia");
  data.set("openingBalance", "10,00");
  data.set("closingBalance", "15,00");
  if (isFile) data.set("statement", new File(["source"], "original.csv"));
  return new Request(url, { method: "POST", body: data });
}

describe("private explicit finance-review endpoint", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.user.mockResolvedValue({ id: "owner", role: "USER" });
    mocks.terms.mockResolvedValue(true);
    mocks.active.mockReturnValue(true);
  });
  it("serves only the authenticated owner's private status", async () => {
    mocks.status.mockImplementation(() => ({
      status: "ready",
      account: getDataOwnerId(),
    }));
    const response = await GET(new Request(url + "?month=2026-11"));
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      status: "ready",
      account: "owner",
    });
    expect(mocks.status).toHaveBeenCalledWith("2026-11");
  });
  it("rejects unrelated users and support before accessing the repository", async () => {
    mocks.user.mockResolvedValueOnce(null);
    expect((await POST(formRequest())).status).toBe(401);
    mocks.user.mockResolvedValueOnce({ id: "support-user", role: "ADMIN" });
    mocks.support.mockResolvedValueOnce({ targetUserId: "owner" });
    expect(
      (
        await GET(
          new Request(url + "?month=2026-11", {
            headers: { cookie: "support=fake" },
          }),
        )
      ).status,
    ).toBe(403);
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(mocks.status).not.toHaveBeenCalled();
  });
  it("handles invalid input and validates the original multipart file inside the authenticated context", async () => {
    expect((await (await GET(new Request(url))).json()).status).toBe("blocked");
    expect(
      (
        await (
          await POST(new Request(url, { method: "POST", body: "wrong" }))
        ).json()
      ).status,
    ).toBe("blocked");
    expect((await (await POST(formRequest(false))).json()).status).toBe(
      "blocked",
    );
    mocks.confirm.mockImplementation((input) => {
      expect(getDataOwnerId()).toBe("owner");
      expect(input.statement.buffer.toString()).toBe("source");
      return { status: "confirmed", account: input.account };
    });
    const response = await POST(formRequest());
    await expect(response.json()).resolves.toEqual({
      status: "confirmed",
      account: "Conta fictícia",
    });
    expect(mocks.confirm).toHaveBeenCalledOnce();
  });
  it("fails closed when disabled or unavailable without returning financial proof data", async () => {
    mocks.confirm.mockRejectedValueOnce(new Error("private mock detail"));
    const response = await POST(formRequest());
    expect(response.status).toBe(503);
    const body = await response.text();
    expect(body).not.toContain("private mock detail");
    expect(body).not.toContain("10,00");
    mocks.active.mockReturnValue(false);
    expect(
      (await (await GET(new Request(url + "?month=2026-11"))).json()).status,
    ).toBe("blocked");
    expect((await (await POST(formRequest())).json()).status).toBe("blocked");
    expect(mocks.confirm).toHaveBeenCalledOnce();
  });
});

describe("source scope", () => {
  const request = (month = "2026-10", owner = "owner", cookie?: string) =>
    new Request(`${url}/source-scope?month=${month}`, {
      headers: {
        "x-finance-expected-owner": owner,
        ...(cookie ? { cookie } : {}),
      },
    });

  beforeEach(() => {
    vi.resetAllMocks();
    mocks.user.mockResolvedValue({ id: "owner", role: "USER" });
    mocks.terms.mockResolvedValue(true);
    mocks.active.mockReturnValue(true);
  });

  it("reads the authenticated scope and prevents shared caches", async () => {
    mocks.loadSources.mockImplementation((month) => ({
      month,
      sources: [{ label: getDataOwnerId() }],
    }));
    const response = await GETScope(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      month: "2026-10",
      sources: [{ label: "owner" }],
    });
  });

  it("blocks unapproved scopes and dates before any database read", async () => {
    mocks.user.mockResolvedValueOnce(null);
    expect((await GETScope(request())).status).toBe(401);
    mocks.user.mockResolvedValueOnce({ id: "support", role: "ADMIN" });
    mocks.support.mockResolvedValueOnce({ targetUserId: "owner" });
    expect(
      (await GETScope(request("2026-10", "owner", "support=fake"))).status,
    ).toBe(403);
    expect((await GETScope(request("2026-10", "wrong"))).status).toBe(403);
    expect((await GETScope(request("2099-10"))).status).toBe(400);
    expect((await GETScope(request("2026-13"))).status).toBe(400);
    mocks.active.mockReturnValueOnce(false);
    expect((await GETScope(request())).status).toBe(404);
    expect(mocks.loadSources).not.toHaveBeenCalled();
  });

  it("only allows a declaration for owned scope and never trusts a client source list", async () => {
    const send = (overrides = {}, owner = "owner") =>
      POSTScope(
        new Request(`${url}/source-scope`, {
          method: "POST",
          headers: { "x-finance-expected-owner": owner },
          body: JSON.stringify({
            month: "2026-10",
            revision: "a".repeat(64),
            outsideSources: "none-known",
            ...overrides,
          }),
        }),
      );
    expect((await send({}, "other-owner")).status).toBe(403);
    expect((await send({ month: "2099-10" })).status).toBe(400);
    expect((await send({ sources: [] })).status).toBe(400);
    expect(mocks.declareSources).not.toHaveBeenCalled();
    mocks.declareSources.mockResolvedValueOnce(null);
    expect((await send()).status).toBe(409);
    mocks.declareSources.mockImplementationOnce(() => ({
      owner: getDataOwnerId(),
    }));
    const result = await send();
    expect(result.status).toBe(200);
    expect(result.headers.get("cache-control")).toBe("no-store");
    expect((await result.json()).owner).toBe("owner");
  });
  it("never leaks database details", async () => {
    mocks.loadSources.mockRejectedValueOnce(
      new Error("private synthetic detail"),
    );
    const response = await GETScope(request());
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("private synthetic detail");
  });
});

describe("finance-review transfer of the current authenticated scope", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.user.mockResolvedValue({ id: "owner", role: "USER" });
    mocks.terms.mockResolvedValue(true);
    mocks.active.mockReturnValue(true);
  });

  it("rejects an old owner hint after switching accounts even with a valid session", async () => {
    const headers = { "x-finance-expected-owner": "former-owner" };
    expect(
      (await GET(new Request(url + "?month=2026-11", { headers }))).status,
    ).toBe(403);
    const body = await formRequest().formData();
    expect(
      (await POST(new Request(url, { method: "POST", body, headers }))).status,
    ).toBe(403);
    expect(mocks.status).not.toHaveBeenCalled();
    expect(mocks.confirm).not.toHaveBeenCalled();
  });

  it("rejects a blank alias and uses a valid selected account in the private status read", async () => {
    const query = (account: string) =>
      new Request(
        url + "?month=2026-11&account=" + encodeURIComponent(account),
        {
          headers: { "x-finance-expected-owner": "owner" },
        },
      );
    expect(await (await GET(query("  "))).json()).toMatchObject({
      status: "blocked",
      reason: expect.stringMatching(/conta válida/),
    });
    expect(mocks.status).not.toHaveBeenCalled();
    mocks.status.mockResolvedValueOnce({
      status: "confirmed",
      account: "Conta fictícia",
    });
    expect(await (await GET(query(" Conta fictícia "))).json()).toMatchObject({
      status: "confirmed",
    });
    expect(mocks.status).toHaveBeenCalledExactlyOnceWith(
      "2026-11",
      "Conta fictícia",
    );
  });

  it("keeps source declaration disabled, handles malformed JSON and redacts write errors", async () => {
    const state = {
      month: "2026-10",
      revision: "c".repeat(64),
      outsideSources: "none-known",
    };
    const send = (body: string) =>
      POSTScope(
        new Request(url + "/source-scope", {
          method: "POST",
          body,
          headers: { "x-finance-expected-owner": "owner" },
        }),
      );
    mocks.active.mockReturnValueOnce(false);
    expect((await send(JSON.stringify(state))).status).toBe(404);
    expect((await send("{")).status).toBe(400);
    expect(mocks.declareSources).not.toHaveBeenCalled();
    mocks.declareSources.mockRejectedValueOnce(
      new Error("fixture detalhe privado"),
    );
    const failed = await send(JSON.stringify(state));
    expect(failed.status).toBe(503);
    expect(failed.headers.get("cache-control")).toBe("no-store");
    expect(await failed.text()).not.toContain("fixture detalhe privado");
  });
});

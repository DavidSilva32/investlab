import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  confirmAuthenticator,
  setUpAuthenticator,
} from "@/backend/controllers/authenticator.controller";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  handler: vi.fn(),
  recordSuccessfulLogin: vi.fn(),
  deleteAll: vi.fn(),
  supportToken: vi.fn(),
}));

vi.mock("@/infrastructure/auth/auth", () => ({
  auth: { handler: mocks.handler, api: { getSession: mocks.getSession } },
}));
vi.mock("@/backend/services/auth.service", () => ({
  authService: { recordSuccessfulLogin: mocks.recordSuccessfulLogin },
}));

vi.mock("@/infrastructure/database/client", () => ({
  getDatabaseClient: () => ({ delete: () => ({ where: mocks.deleteAll }) }),
}));
vi.mock("@/backend/services/admin-support-view.service", () => ({
  readAdminSupportViewToken: mocks.supportToken,
}));

const origin = "https://example.test";
function request(body: unknown, browserOrigin = origin) {
  return new Request(`${origin}/api/auth/confirm-authenticator`, {
    method: "POST",
    headers: { Origin: browserOrigin, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("confirmAuthenticator", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getSession.mockResolvedValue(null);
    mocks.recordSuccessfulLogin.mockResolvedValue(true);
  });

  it("validates the request before using authentication services", async () => {
    const body = { method: "totp", code: "123456" };
    expect(
      (await confirmAuthenticator(request(body, "https://other.test"))).status,
    ).toBe(403);
    expect(
      (await confirmAuthenticator(request({ ...body, code: "a" }))).status,
    ).toBe(400);
    expect(
      (await confirmAuthenticator(request({ ...body, trustDevice: true })))
        .status,
    ).toBe(400);
    expect(mocks.handler).not.toHaveBeenCalled();
  });

  it("uses separate confirmation for already signed-in accounts", async () => {
    mocks.getSession.mockResolvedValue({ user: { id: "fixture" } });
    expect(
      (await confirmAuthenticator(request({ method: "totp", code: "123456" })))
        .status,
    ).toBe(409);
    expect(mocks.handler).not.toHaveBeenCalled();
  });

  it("maps expired challenges and includes the cookie clearing response", async () => {
    mocks.handler.mockResolvedValue(
      Response.json(
        { code: "INVALID_TWO_FACTOR_COOKIE" },
        {
          status: 401,
          headers: { "Set-Cookie": "fixture.challenge=; Max-Age=0; HttpOnly" },
        },
      ),
    );
    const r = await confirmAuthenticator(
      request({ method: "totp", code: "123456" }),
    );
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({
      message: "A confirmação expirou. Volte ao login e tente de novo.",
    });
    expect(r.headers.getSetCookie()).toEqual([
      "fixture.challenge=; Max-Age=0; HttpOnly",
    ]);
    expect(mocks.recordSuccessfulLogin).not.toHaveBeenCalled();
  });

  it("does not forward any session if account eligibility cannot be found", async () => {
    mocks.recordSuccessfulLogin.mockResolvedValue(false);
    mocks.handler.mockResolvedValue(
      Response.json(
        { token: "test-token", user: { email: "account@example.test" } },
        {
          headers: { "Set-Cookie": "fixture.session=discarded; HttpOnly" },
        },
      ),
    );
    const r = await confirmAuthenticator(
      request({ method: "recovery", code: "abcde-12345" }),
    );
    expect(r.status).toBe(401);
    expect(r.headers.getSetCookie()).toEqual([]);
  });

  it("records success and only returns the minimum result plus provider cookies", async () => {
    mocks.handler.mockImplementation(async (r: Request) => {
      expect(new URL(r.url).pathname).toBe(
        "/api/auth/two-factor/verify-backup-code",
      );
      expect(await r.json()).toEqual({
        code: "abcde-12345",
        trustDevice: false,
      });
      return Response.json(
        {
          token: "test-token",
          user: { email: "account@example.test", other: "private" },
        },
        {
          headers: { "Set-Cookie": "fixture.session=opaque; HttpOnly" },
        },
      );
    });

    const r = await confirmAuthenticator(
      request({ method: "recovery", code: "abcde-12345" }),
    );
    expect(r.status).toBe(200);
    expect(r.headers.getSetCookie()).toEqual([
      "fixture.session=opaque; HttpOnly",
    ]);
    expect(r.headers.get("Cache-Control")).toBe("no-store");
    expect(await r.json()).toEqual({ ok: true });
    expect(mocks.recordSuccessfulLogin).toHaveBeenCalledWith(
      "account@example.test",
    );
  });
});

describe("setUpAuthenticator", () => {
  const adminSession = {
    user: { id: "fixture-admin", role: "ADMIN", accountStatus: "ACTIVE" },
  };

  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getSession.mockResolvedValue(adminSession);
  });

  it("rejects account changes outside a direct administrator session", async () => {
    const body = { step: "begin", password: "fixture-password" };
    mocks.getSession.mockResolvedValueOnce({
      user: { id: "regular", role: "USER", accountStatus: "ACTIVE" },
    });
    expect((await setUpAuthenticator(request(body))).status).toBe(403);
    mocks.supportToken.mockReturnValueOnce("support");
    expect((await setUpAuthenticator(request(body))).status).toBe(403);
    mocks.getSession.mockResolvedValueOnce({
      user: { ...adminSession.user, twoFactorEnabled: true },
    });
    expect((await setUpAuthenticator(request(body))).status).toBe(409);
    expect(mocks.handler).not.toHaveBeenCalled();
  });

  it("supplies only the locally entered setup key and the one-use codes", async () => {
    const result = { key: "ABCDEF234567", recoveryCodes: ["AbCde-19724"] };
    mocks.handler.mockResolvedValue(
      Response.json({
        totpURI: `otpauth://totp/Fixture?secret=${result.key}`,
        backupCodes: result.recoveryCodes,
        other: "not forwarded",
      }),
    );
    const r = await setUpAuthenticator(
      request({ step: "begin", password: "fixture-password" }),
    );
    expect(r.status).toBe(200);
    expect(r.headers.get("Cache-Control")).toBe("no-store");
    expect(await r.json()).toEqual(result);
    expect(mocks.deleteAll).not.toHaveBeenCalled();
  });

  it("revokes older sessions after setup and does not forward a replacement session", async () => {
    mocks.handler.mockResolvedValue(
      Response.json(
        { token: "fixture-token", user: { email: "fixture@example.test" } },
        {
          headers: { "Set-Cookie": "fixture.session=not-forwarded; HttpOnly" },
        },
      ),
    );
    const r = await setUpAuthenticator(
      request({ step: "activate", code: "123456" }),
    );
    expect(await r.json()).toEqual({ ok: true });
    expect(r.headers.getSetCookie()).toEqual([]);
    expect(mocks.deleteAll).toHaveBeenCalledOnce();
  });

  it("returns the wait duration when the provider rate-limits repeated codes", async () => {
    mocks.handler.mockResolvedValue(
      Response.json(
        {},
        {
          status: 429,
          headers: { "Retry-After": "7" },
        },
      ),
    );
    const r = await setUpAuthenticator(
      request({ step: "activate", code: "123456" }),
    );
    expect(r.status).toBe(429);
    expect(r.headers.get("Retry-After")).toBe("7");
    expect(mocks.deleteAll).not.toHaveBeenCalled();
  });
});

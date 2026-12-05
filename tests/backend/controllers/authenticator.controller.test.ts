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

describe("authenticator error paths", () => {
  const totp = { method: "totp", code: "123456" };
  const begin = { step: "begin", password: "test-only-password" };
  const activation = { step: "activate", code: "123456" };
  const invalidJSON = () =>
    new Request(origin + "/api/auth/confirm-authenticator", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: "{",
    });
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getSession.mockResolvedValue(null);
  });

  it("handles malformed JSON and refuses unexpected content types", async () => {
    expect((await confirmAuthenticator(invalidJSON())).status).toBe(400);
    const wrongType = new Request(origin, { headers: { Origin: origin } });
    expect((await confirmAuthenticator(wrongType)).status).toBe(403);
    expect(mocks.handler).not.toHaveBeenCalled();
  });

  it.each([
    [429, { code: "RATE_LIMITED" }, 429, /Muitas tentativas/],
    [400, { code: "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE" }, 401, /expirou/],
    [401, { code: "INVALID_CODE" }, 401, /incorreto/],
    [500, { code: "INTERNAL" }, 503, /agora/],
  ] as const)(
    "handles confirmation provider status %s",
    async (providerStatus, body, status, message) => {
      mocks.handler.mockResolvedValue(
        Response.json(body, { status: providerStatus }),
      );
      const result = await confirmAuthenticator(request(totp));
      expect(result.status).toBe(status);
      expect((await result.json()).message).toMatch(message);
      expect(mocks.recordSuccessfulLogin).not.toHaveBeenCalled();
    },
  );

  it("handles malformed provider replies and does not pass unexpected details to the browser", async () => {
    mocks.handler
      .mockResolvedValueOnce(new Response("unexpected", { status: 401 }))
      .mockResolvedValueOnce(Response.json({ unexpected: true }));
    expect((await confirmAuthenticator(request(totp))).status).toBe(401);
    expect((await confirmAuthenticator(request(totp))).status).toBe(401);
    expect(mocks.recordSuccessfulLogin).not.toHaveBeenCalled();
    mocks.getSession.mockRejectedValueOnce(
      new Error("private dependency failure"),
    );
    const result = await confirmAuthenticator(request(totp));
    expect(result.status).toBe(503);
    expect(JSON.stringify(await result.json())).not.toContain(
      "private dependency",
    );
  });

  it("rejects foreign origins, invalid setup inputs and inactive administrators", async () => {
    expect(
      (await setUpAuthenticator(request(begin, "https://other.test"))).status,
    ).toBe(403);
    expect((await setUpAuthenticator(invalidJSON())).status).toBe(400);
    expect(
      (await setUpAuthenticator(request({ step: "activate", code: "bad" })))
        .status,
    ).toBe(400);
    mocks.getSession.mockResolvedValueOnce({
      user: { id: "pending", role: "ADMIN", accountStatus: "PENDING" },
    });
    expect((await setUpAuthenticator(request(begin))).status).toBe(403);
    expect(mocks.handler).not.toHaveBeenCalled();
  });

  describe("with an active administrator", () => {
    beforeEach(() => {
      mocks.getSession.mockResolvedValue({
        user: { id: "local", role: "ADMIN", accountStatus: "ACTIVE" },
      });
    });

    it.each([
      [begin, 400, 400, /Confira a senha/],
      [activation, 400, 400, /Confira o código/],
      [begin, 503, 503, /agora/],
    ] as const)(
      "handles setup rejection without changing any session",
      async (input, sourceStatus, status, errorText) => {
        mocks.handler.mockResolvedValue(
          Response.json({}, { status: sourceStatus }),
        );
        const result = await setUpAuthenticator(request(input));
        expect(result.status).toBe(status);
        expect((await result.json()).message).toMatch(errorText);
        expect(mocks.deleteAll).not.toHaveBeenCalled();
      },
    );

    it.each([
      null,
      {
        totpURI: "https://example.test/totp?secret=ABCDEF",
        backupCodes: ["abcde-12345"],
      },
      {
        totpURI: "otpauth://hotp/Fixture?secret=ABCDEF",
        backupCodes: ["abcde-12345"],
      },
      { totpURI: "otpauth://totp/Fixture", backupCodes: ["abcde-12345"] },
      {
        totpURI: "otpauth://totp/Fixture?secret=bad",
        backupCodes: ["abcde-12345"],
      },
    ])("refuses unusable setup details from the provider", async (payload) => {
      mocks.handler.mockResolvedValueOnce(
        payload ? Response.json(payload) : new Response("not-json"),
      );
      expect((await setUpAuthenticator(request(begin))).status).toBe(503);
    });

    it("does not finish activation on an invalid reply or database failure", async () => {
      mocks.handler.mockResolvedValueOnce(Response.json({ partial: true }));
      expect((await setUpAuthenticator(request(activation))).status).toBe(503);
      expect(mocks.deleteAll).not.toHaveBeenCalled();
      mocks.handler.mockResolvedValueOnce(
        Response.json({
          token: "fixture",
          user: { email: "fixture@example.test" },
        }),
      );
      mocks.deleteAll.mockRejectedValueOnce(
        new Error("private database failure"),
      );
      const result = await setUpAuthenticator(request(activation));
      expect(result.status).toBe(503);
      expect(JSON.stringify(await result.json())).not.toContain(
        "private database",
      );
    });
  });
});

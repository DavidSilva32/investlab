import { describe, expect, it, vi } from "vitest";
import { POST as confirm } from "@/app/api/auth/confirm-authenticator/route";
import { POST as setup } from "@/app/api/admin/authenticator/route";

const mocks = vi.hoisted(() => ({ confirm: vi.fn(), setup: vi.fn() }));
vi.mock("@/backend/controllers/authenticator.controller", () => ({
  confirmAuthenticator: mocks.confirm,
  setUpAuthenticator: mocks.setup,
}));

describe("app authenticator routes", () => {
  it("dispatches app login and admin configuration through their own handlers", async () => {
    mocks.confirm.mockResolvedValueOnce(Response.json({ ok: true }));
    mocks.setup.mockResolvedValueOnce(Response.json({ ok: true }));
    const login = new Request(
      "https://example.test/api/auth/confirm-authenticator",
      { method: "POST" },
    );
    const admin = new Request("https://example.test/api/admin/authenticator", {
      method: "POST",
    });
    expect((await confirm(login)).ok).toBe(true);
    expect((await setup(admin)).ok).toBe(true);
    expect(mocks.confirm).toHaveBeenCalledWith(login);
    expect(mocks.setup).toHaveBeenCalledWith(admin);
  });
});

vi.mock("@/infrastructure/logging/api-request", () => ({
  withApiRequestLogging: (
    _method: string,
    _path: string,
    handle: (r: Request) => Promise<Response>,
  ) => handle,
}));

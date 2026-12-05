import { describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/auth/[...all]/route";

const handler = vi.hoisted(() => vi.fn());
vi.mock("@/infrastructure/auth/auth", () => ({
  authHandler: { POST: handler },
}));

describe("provider authenticator boundary", () => {
  it("keeps raw authenticator operations out of the catch-all route", async () => {
    for (const operation of [
      "enable",
      "disable",
      "verify-totp",
      "verify-backup-code",
      "generate-backup-codes",
    ]) {
      const response = await POST(
        new Request(`https://example.test/api/auth/two-factor/${operation}`, {
          method: "POST",
        }),
      );
      expect(response.status).toBe(404);
    }
    expect(handler).not.toHaveBeenCalled();
  });

  it("returns a bad request for invalid URL encoding", async () => {
    const response = await POST(
      new Request("https://example.test/api/auth/%ZZ", { method: "POST" }),
    );
    expect(response.status).toBe(400);
  });

  it("continues forwarding existing non-authenticator routes", async () => {
    handler.mockResolvedValue(Response.json({ ok: true }));
    const response = await POST(
      new Request("https://example.test/api/auth/oauth2/token", {
        method: "POST",
      }),
    );
    expect(response.ok).toBe(true);
    expect(handler).toHaveBeenCalledOnce();
  });
});

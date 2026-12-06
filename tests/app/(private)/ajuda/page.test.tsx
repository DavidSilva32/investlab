import { afterEach, describe, expect, it, vi } from "vitest";
import LegacyHelpPage from "@/app/(private)/ajuda/page";
import LoginPage from "@/app/(public)/login/page";

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));

afterEach(() => vi.unstubAllEnvs());

describe("Legacy help path", () => {
  it("redirects internally to the authenticated Dashboard and does not start WhatsApp", () => {
    expect(() => LegacyHelpPage()).toThrow("redirect:/dashboard");
  });

  it("never passes the authenticated contact to the public login", async () => {
    vi.stubEnv("PRIVACY_SUPPORT_WHATSAPP_NUMBER", "447700900123");
    vi.stubEnv("SUPPORT_WHATSAPP_NUMBER", "");
    const page = await LoginPage({ searchParams: Promise.resolve({}) });
    expect(page.props.supportWhatsAppUrl).toBeNull();
  });
});

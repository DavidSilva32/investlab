import { afterEach, expect, it, vi } from "vitest";
import { privateWhatsAppSupport } from "@/lib/private-whatsapp-support";

afterEach(() => vi.unstubAllEnvs());

it("is disabled in preview even if the server variable was set", () => {
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("PRIVACY_SUPPORT_WHATSAPP_NUMBER", "447700900123");
  expect(privateWhatsAppSupport(false, "beta")).toBeNull();
});

it("is disabled in impersonation, but uses separate neutral messages in the own account", () => {
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("PRIVACY_SUPPORT_WHATSAPP_NUMBER", "447700900123");
  expect(privateWhatsAppSupport(true, "beta")).toBeNull();
  for (const mode of ["beta", "privacy"] as const) {
    const url = new URL(privateWhatsAppSupport(false, mode)!);
    expect(url.origin).toBe("https://wa.me");
    expect(url.searchParams.get("text")).toBe(
      mode === "beta"
        ? "Olá, gostaria de falar com a equipe sobre o InvestLab."
        : "Olá, preciso de ajuda com privacidade e dados no InvestLab.",
    );
  }
});

it("does not reuse the public recovery contact", () => {
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("SUPPORT_WHATSAPP_NUMBER", "447700900123");
  vi.stubEnv("PRIVACY_SUPPORT_WHATSAPP_NUMBER", "");
  expect(privateWhatsAppSupport(false, "beta")).toBeNull();
});

// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getAuthenticatedUser } from "@/infrastructure/auth/authorization";
import AppHelpPage from "@/app/(private)/ajuda/page";
import LoginPage from "@/app/(public)/login/page";

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/infrastructure/auth/authorization", () => ({
  getAuthenticatedUser: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("Ajuda e feedback", () => {
  it("requires a verified session, even when the private contact is configured", async () => {
    vi.stubEnv("PRIVACY_SUPPORT_WHATSAPP_NUMBER", "447700900123");
    vi.mocked(getAuthenticatedUser).mockResolvedValueOnce(null);
    await expect(AppHelpPage()).rejects.toThrow("redirect:/entrar");
  });

  it("shows a labeled user-controlled WhatsApp link with a neutral message", async () => {
    vi.stubEnv("PRIVACY_SUPPORT_WHATSAPP_NUMBER", "447700900123");
    vi.mocked(getAuthenticatedUser).mockResolvedValueOnce({
      id: "fake-owner",
    } as never);
    render(await AppHelpPage());
    expect(
      screen.getByText(/sugerir uma melhoria ou relatar um erro/),
    ).toBeTruthy();
    const contact = screen.getByRole("link", { name: "Falar no WhatsApp" });
    const url = new URL(contact.getAttribute("href")!);
    expect(url.origin).toBe("https://wa.me");
    expect(url.pathname).toBe("/447700900123");
    expect([...url.searchParams.entries()]).toEqual([
      ["text", "Olá, gostaria de falar com a equipe sobre o InvestLab."],
    ]);
    expect(contact.getAttribute("target")).toBe("_blank");
    expect(contact.getAttribute("rel")).toBe("noopener noreferrer");
    expect(screen.getByText(/Não envie senhas, tokens, extratos/)).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Solicitações sobre privacidade e dados" })
        .getAttribute("href"),
    ).toBe("/privacidade-conta");
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("never passes the authenticated contact to the public login", async () => {
    vi.stubEnv("PRIVACY_SUPPORT_WHATSAPP_NUMBER", "447700900123");
    vi.stubEnv("SUPPORT_WHATSAPP_NUMBER", "");
    const page = await LoginPage({ searchParams: Promise.resolve({}) });
    expect(page.props.supportWhatsAppUrl).toBeNull();
  });

  it("does not use the public login recovery contact as a fallback", async () => {
    vi.stubEnv("PRIVACY_SUPPORT_WHATSAPP_NUMBER", "");
    vi.stubEnv("SUPPORT_WHATSAPP_NUMBER", "447700900123");
    vi.mocked(getAuthenticatedUser).mockResolvedValueOnce({
      id: "fake-owner",
    } as never);
    render(await AppHelpPage());
    expect(screen.getByRole("status").textContent).toContain("indisponível");
    expect(
      screen.queryByRole("link", { name: "Falar no WhatsApp" }),
    ).toBeNull();
  });
});

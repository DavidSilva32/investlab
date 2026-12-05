// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AdministrativeSecurityPage from "@/app/(private)/admin/seguranca/page";

const mocks = vi.hoisted(() => ({ user: vi.fn(), support: vi.fn() }));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({
    title,
    children,
  }: {
    title: string;
    children: import("react").ReactNode;
  }) => (
    <main data-testid="admin-shell">
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(path);
  },
}));
vi.mock("@/infrastructure/auth/authorization", () => ({
  getAuthenticatedUser: mocks.user,
}));
vi.mock("@/backend/services/admin-support-view.service", () => ({
  readAdminSupportViewToken: mocks.support,
}));
vi.mock(
  "@/app/(private)/admin/seguranca/_components/authenticator-setup",
  () => ({
    AuthenticatorSetup: ({ enabled }: { enabled: boolean }) => (
      <span>{enabled ? "Ativo" : "Ainda não ativo"}</span>
    ),
  }),
);

describe("administrative security page", () => {
  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
  });

  it("requires direct administrator access", async () => {
    mocks.user.mockResolvedValueOnce(null);
    await expect(AdministrativeSecurityPage()).rejects.toThrow("/entrar");
    mocks.user.mockResolvedValueOnce({ role: "USER" });
    await expect(AdministrativeSecurityPage()).rejects.toThrow("/admin");
    mocks.user.mockResolvedValueOnce({ role: "ADMIN" });
    mocks.support.mockReturnValueOnce("active-support");
    await expect(AdministrativeSecurityPage()).rejects.toThrow("/admin");
  });

  it.each([true, false])(
    "renders the correct state when enabled = %s",
    async (enabled) => {
      mocks.user.mockResolvedValueOnce({
        role: "ADMIN",
        twoFactorEnabled: enabled,
      });
      render(await AdministrativeSecurityPage());
      expect(screen.getByTestId("admin-shell")).toBeTruthy();
      expect(
        screen.getByRole("heading", { name: "Verificação em duas etapas" }),
      ).toBeTruthy();
      expect(
        screen.getByRole("heading", { name: "Segurança do acesso" }),
      ).toBeTruthy();
      expect(
        screen.getByText(enabled ? "Ativo" : "Ainda não ativo"),
      ).toBeTruthy();
    },
  );
});

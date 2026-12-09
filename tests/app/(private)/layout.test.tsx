import { Suspense, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { getAuthenticatedUser } from "@/infrastructure/auth/authorization";
import PrivateLayout from "@/app/(private)/layout";
import { ValidatedPrivateLayout } from "@/app/(private)/_components/validated-private-layout";
import { SessionCheckLoading } from "@/app/(private)/_components/session-check-loading";
import { ShellUserProvider } from "@/components/app-shell";
import { readAdminSupportViewToken } from "@/backend/services/admin-support-view.service";
import { privacyCenterService } from "@/backend/services/privacy-center.service";
import { plannerRepository } from "@/backend/repositories/planner.repository";
import { TermsAcceptanceGate } from "@/app/(private)/_components/terms-acceptance-gate";

vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));
vi.mock("@/infrastructure/auth/authorization", () => ({
  getAuthenticatedUser: vi.fn(),
}));
vi.mock("@/backend/services/admin-support-view.service", () => ({
  readAdminSupportViewToken: vi.fn(() => null),
}));
vi.mock("@/backend/repositories/planner.repository", () => ({
  plannerRepository: { canUseWorkspace: vi.fn(async () => false) },
}));
vi.mock("@/backend/services/privacy-center.service", () => ({
  privacyCenterService: { hasAcceptedCurrentTerms: vi.fn() },
}));

describe("PrivateLayout", () => {
  it("uses branding for the shared admission gate, not the route body", () => {
    const result = PrivateLayout({ children: "private" });
    expect(result.type).toBe(Suspense);
    expect(result.props.fallback.type).toBe(SessionCheckLoading);
    expect(result.props.children.type).toBe(ValidatedPrivateLayout);
  });

  it("redirects when the Better Auth session has no user", async () => {
    vi.mocked(getAuthenticatedUser).mockResolvedValueOnce(null);

    await expect(
      ValidatedPrivateLayout({ children: "private" as unknown as ReactNode }),
    ).rejects.toThrow("redirect:/entrar");
  });

  it("renders private pages after validating the session", async () => {
    vi.mocked(
      privacyCenterService.hasAcceptedCurrentTerms,
    ).mockResolvedValueOnce(true);
    vi.mocked(getAuthenticatedUser).mockResolvedValueOnce({
      id: "user-1",
      name: "Test User",
      email: "user@example.com",
      role: "USER",
    } as never);
    const children = "private" as unknown as ReactNode;

    const result = await ValidatedPrivateLayout({ children });
    expect(result.type).toBe(ShellUserProvider);
    expect(result.props.user).toEqual({
      id: "user-1",
      name: "Test User",
      email: "user@example.com",
      role: "USER",
      plannerEnabled: false,
      phone: null,
      betaExpiresAt: null,
    });
    expect(result.props.achievementsEnabled).toBe(
      process.env.NODE_ENV !== "production" &&
        process.env.VERCEL_ENV !== "preview",
    );
    expect(result.props.children.type).toBe(Suspense);
    expect(result.props.children.props.fallback).toBeNull();
    expect(result.props.children.props.children).toBe(children);
  });

  it("normalizes a missing profile name and preserves the ADMIN role for the shell", async () => {
    vi.mocked(
      privacyCenterService.hasAcceptedCurrentTerms,
    ).mockResolvedValueOnce(true);
    vi.mocked(getAuthenticatedUser).mockResolvedValueOnce({
      id: "admin-1",
      name: null,
      email: "admin@example.com",
      role: "ADMIN",
    } as never);
    const children = "private admin" as unknown as ReactNode;

    const result = await ValidatedPrivateLayout({ children });

    expect(result.type).toBe(ShellUserProvider);
    expect(result.props.user).toEqual({
      id: "admin-1",
      plannerEnabled: false,
      name: "",
      email: "admin@example.com",
      role: "ADMIN",
      phone: null,
      betaExpiresAt: null,
      authenticatorEnabled: false,
    });
  });

  it.each([
    [false, true],
    [true, undefined],
  ])(
    "does not share another account's authenticator while support view is active (%s)",
    async (support, expected) => {
      vi.mocked(readAdminSupportViewToken).mockReturnValueOnce(
        support ? "synthetic-support-view" : null,
      );
      vi.mocked(
        privacyCenterService.hasAcceptedCurrentTerms,
      ).mockResolvedValueOnce(true);
      vi.mocked(getAuthenticatedUser).mockResolvedValueOnce({
        id: "admin-1",
        name: "Admin fixture",
        email: "admin@example.test",
        role: "ADMIN",
        twoFactorEnabled: true,
      } as never);
      const result = await ValidatedPrivateLayout({
        children: "private admin",
      });
      expect(result.props.user.authenticatorEnabled).toBe(expected);
      if (support) expect(result.props.achievementsEnabled).toBe(false);
    },
  );

  it("exposes the eligible administrator’s own planner navigation but never in support mode", async () => {
    vi.mocked(getAuthenticatedUser).mockResolvedValue({
      id: "admin",
      role: "ADMIN",
      email: "admin@example.test",
    } as never);
    vi.mocked(privacyCenterService.hasAcceptedCurrentTerms).mockResolvedValue(
      true,
    );
    vi.mocked(readAdminSupportViewToken)
      .mockReturnValueOnce(null)
      .mockReturnValueOnce("support");
    vi.mocked(plannerRepository.canUseWorkspace).mockResolvedValueOnce(true);
    const own = await ValidatedPrivateLayout({ children: "own" });
    expect(own.props.user.plannerEnabled).toBe(true);
    expect(own.props.user.role).toBe("ADMIN");
    expect(plannerRepository.canUseWorkspace).toHaveBeenLastCalledWith("admin");
    const support = await ValidatedPrivateLayout({ children: "support" });
    expect(support.props.user.plannerEnabled).toBe(false);
  });

  it("includes granted planner capabilities for normal accounts and fails closed", async () => {
    vi.mocked(privacyCenterService.hasAcceptedCurrentTerms)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true);
    const user = {
      id: "granted",
      role: "USER",
      email: "granted@example.test",
    } as never;
    vi.mocked(getAuthenticatedUser)
      .mockResolvedValueOnce(user)
      .mockResolvedValueOnce(user);
    vi.mocked(plannerRepository.canUseWorkspace)
      .mockResolvedValueOnce(true)
      .mockRejectedValueOnce(new Error("db"));
    expect(
      (await ValidatedPrivateLayout({ children: "user" })).props.user
        .plannerEnabled,
    ).toBe(true);
    expect(
      (await ValidatedPrivateLayout({ children: "user" })).props.user
        .plannerEnabled,
    ).toBe(false);
  });

  it("renders only the required Terms gate until the current version is accepted", async () => {
    vi.mocked(getAuthenticatedUser).mockResolvedValueOnce({
      id: "user-1",
      name: "Test User",
      email: "user@example.com",
      role: "USER",
    } as never);
    vi.mocked(
      privacyCenterService.hasAcceptedCurrentTerms,
    ).mockResolvedValueOnce(false);

    const result = await ValidatedPrivateLayout({
      children: "private financial data" as unknown as ReactNode,
    });

    expect(result.type).toBe(ShellUserProvider);
    expect(result.props.achievementsEnabled).toBe(false);
    expect(result.props.children.type).toBe(TermsAcceptanceGate);
    expect(result.props.children.props.version).toBe("termos-2026-10-22.1");
  });
});

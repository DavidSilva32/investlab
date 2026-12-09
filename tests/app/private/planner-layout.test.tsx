import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  headers: vi.fn(),
  user: vi.fn(),
  cookie: vi.fn(),
  grant: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(url);
  }),
}));
vi.mock("next/headers", () => ({ headers: m.headers }));
vi.mock("next/navigation", () => ({ redirect: m.redirect }));
vi.mock("@/infrastructure/auth/authorization", () => ({
  getAuthenticatedUser: m.user,
}));
vi.mock("@/backend/services/admin-support-view.service", () => ({
  hasAdminSupportViewCookie: m.cookie,
}));
vi.mock("@/backend/repositories/planner.repository", () => ({
  plannerRepository: { canUseWorkspace: m.grant },
}));
import Layout from "@/app/(private)/mesa-do-planejador/layout";
const children = "private";
const redirectTarget = "/privacidade-conta#compartilhamento-com-planejador";
beforeEach(() => {
  vi.resetAllMocks();
  m.headers.mockResolvedValue(new Headers());
  m.cookie.mockReturnValue(false);
});
it("redirects anonymous requests before reading workspace data", async () => {
  m.user.mockResolvedValue(null);
  await expect(Layout({ children })).rejects.toThrow("/entrar");
  expect(m.grant).not.toHaveBeenCalled();
});
it("does not trust admin role, support impersonation or grant lookup errors", async () => {
  m.user.mockResolvedValue({ id: "user", role: "ADMIN" });
  m.grant.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error("db"));
  await expect(Layout({ children })).rejects.toThrow(redirectTarget);
  await expect(Layout({ children })).rejects.toThrow(redirectTarget);
  m.cookie.mockReturnValueOnce(true);
  await expect(Layout({ children })).rejects.toThrow(redirectTarget);
  expect(m.grant).toHaveBeenCalledTimes(2);
});
it("renders only after an active explicit workspace grant", async () => {
  m.user.mockResolvedValue({ id: "user" });
  m.grant.mockResolvedValue(true);
  expect(await Layout({ children })).toBe(children);
});

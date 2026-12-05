// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import AdminAuditPage from "@/app/(private)/admin/auditoria/page";

const mock = vi.hoisted(() => ({ cookie: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (location: string) => {
    throw new Error(`redirect:${location}`);
  },
}));
vi.mock("@/backend/services/admin-support-view.service", () => ({
  hasAdminSupportViewCookie: mock.cookie,
}));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({
    title,
    children,
  }: {
    title: string;
    children: React.ReactNode;
  }) => (
    <>
      <h1>{title}</h1>
      {children}
    </>
  ),
}));
vi.mock("@/app/(private)/admin/auditoria/_components/audit-trail", () => ({
  AuditTrail: () => <p>Auditoria de teste</p>,
}));
afterEach(cleanup);

it("blocks the audit page while a support view is active", async () => {
  mock.cookie.mockReturnValue(true);
  await expect(AdminAuditPage()).rejects.toThrow("redirect:/admin");
});

it("shows the normal administrator the retention limit and list", async () => {
  mock.cookie.mockReturnValue(false);
  render(await AdminAuditPage());
  expect(screen.getByRole("heading", { name: "Auditoria" })).toBeTruthy();
  expect(screen.getByText(/últimos 90 dias/)).toBeTruthy();
  expect(screen.getByText("Auditoria de teste")).toBeTruthy();
});

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import AdminUsersPage from "@/app/(private)/admin/users/page";

vi.mock("@/components/app-shell", () => ({
  AppShell: ({
    title,
    children,
  }: React.PropsWithChildren<{ title: string }>) => (
    <main data-title={title}>{children}</main>
  ),
}));
vi.mock("@/app/(private)/admin/users/_components/admin-users-client", () => ({
  AdminUsersClient: ({
    attentionFilter,
  }: {
    attentionFilter: string | null;
  }) => (
    <section data-attention={attentionFilter ?? "none"}>
      Gestão de usuários
    </section>
  ),
}));

describe("AdminUsersPage", () => {
  it("renders the minimal user administration inside the application shell", async () => {
    const html = renderToStaticMarkup(
      await AdminUsersPage({ searchParams: Promise.resolve({}) }),
    );
    expect(html).toContain('data-title="Pessoas e acessos"');
    expect(html).toContain("Gestão de usuários");
  });
  it.each([
    ["beta-a-vencer", "beta-a-vencer"],
    ["ignorar", "none"],
    [["beta-a-vencer", "beta-vencido"], "none"],
  ])("validates the attention query (%s)", async (pendencia, expected) => {
    const html = renderToStaticMarkup(
      await AdminUsersPage({ searchParams: Promise.resolve({ pendencia }) }),
    );
    expect(html).toContain(`data-attention="${expected}"`);
  });
});

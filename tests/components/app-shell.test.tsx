// @vitest-environment jsdom
import {
  act,
  cleanup,
  render,
  screen,
  within,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const navigation = vi.hoisted(() => ({
  pathname: "/carteira" as string | null,
  refresh: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ refresh: navigation.refresh }),
}));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    className,
    onClick,
    "aria-current": ariaCurrent,
    "aria-label": ariaLabel,
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
    onClick?: React.MouseEventHandler<HTMLAnchorElement>;
    "aria-current"?: "page";
    "aria-label"?: string;
  }) => (
    <a
      href={href}
      className={className}
      onClick={(event) => {
        onClick?.(event);
        event.preventDefault();
      }}
      aria-current={ariaCurrent}
      aria-label={ariaLabel}
    >
      {children}
    </a>
  ),
}));
vi.mock("@/components/logout-button", () => ({
  LogoutButton: () => <button>Sair</button>,
}));
import {
  AppShell,
  ShellUserProvider,
  useAdminSupportView,
  useShellAuthenticatedUserId,
} from "@/components/app-shell";
import type { ShellUser } from "@/components/app-shell";
import { BrandLogo } from "@/components/brand-logo";

const admin = {
  name: "David Silva",
  email: "david@example.com",
  role: "ADMIN" as const,
};
const regularUser = { ...admin, role: "USER" as const };

function renderShell(
  user: ShellUser = regularUser,
  supportWhatsAppUrl?: string,
) {
  return render(
    <ShellUserProvider user={user} supportWhatsAppUrl={supportWhatsAppUrl}>
      <AppShell title="Carteira">
        <p>Conteúdo</p>
      </AppShell>
    </ShellUserProvider>,
  );
}

function SupportModeProbe() {
  return <p>Support mode: {String(useAdminSupportView())}</p>;
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("AppShell", () => {
  it("shows the planner entry only with the explicit capability", () => {
    const initial = renderShell(regularUser);
    expect(
      screen.queryByRole("link", { name: "Área do Planejador" }),
    ).toBeNull();
    initial.unmount();
    renderShell({ ...regularUser, plannerEnabled: true });
    expect(
      screen
        .getByRole("link", { name: "Área do Planejador" })
        .getAttribute("href"),
    ).toBe("/mesa-do-planejador");
  });

  it("keeps launchers clear of the open mobile navigation", async () => {
    const user = userEvent.setup();
    const launcher = () =>
      screen.queryByRole("link", { name: "Falar com suporte pelo WhatsApp" });
    renderShell(regularUser, "https://wa.me/447700900123");
    expect(launcher()).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Abrir menu" }));
    expect(launcher()).toBeNull();
    await user.keyboard("{Escape}");
    expect(
      await screen.findByRole("link", {
        name: "Falar com suporte pelo WhatsApp",
      }),
    ).toBeTruthy();
  });

  it("hides the configured support shortcut while admin impersonation is unverified or active", async () => {
    const supportView = {
      target: {
        id: "fixture",
        name: "Pessoa fictícia",
        email: "fixture@example.test",
      },
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
    };
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockImplementation(async () =>
          Response.json({ supportView, targets: [] }),
        ),
    );
    renderShell(admin, "https://wa.me/447700900123");
    expect(
      screen.queryByRole("link", { name: "Falar com suporte pelo WhatsApp" }),
    ).toBeNull();
    expect(await screen.findByText(/Visualização de suporte/)).toBeTruthy();
    expect(
      screen.queryByRole("link", { name: "Falar com suporte pelo WhatsApp" }),
    ).toBeNull();
  });

  it("checks the achievement queue only in an enabled own account view", async () => {
    const fetchQueue = vi.fn(async (input: string) =>
      input === "/api/portfolio/achievements"
        ? Response.json({ earned: false, pending: false, frameEnabled: false })
        : Response.json({
            supportView: {
              target: {
                id: "synthetic-support-target",
                name: "Conta fictícia",
                email: "support-fixture@example.test",
              },
              expiresAt: new Date(Date.now() + 60_000).toISOString(),
            },
            targets: [],
          }),
    );
    vi.stubGlobal("fetch", fetchQueue);
    const wrap = (user: ShellUser, enabled: boolean) => (
      <ShellUserProvider
        key={user.id}
        user={user}
        achievementsEnabled={enabled}
      >
        <AppShell title="Carteira">Conteúdo</AppShell>
      </ShellUserProvider>
    );
    const view = render(wrap({ ...regularUser, id: "synthetic-owner" }, false));
    expect(fetchQueue).not.toHaveBeenCalled();
    view.rerender(wrap({ ...admin, id: "synthetic-admin" }, true));
    await screen.findByText(/Visualização de suporte/);
    expect(fetchQueue.mock.calls.map(([path]) => path)).not.toContain(
      "/api/portfolio/achievements",
    );
    view.rerender(wrap({ ...regularUser, id: "synthetic-owner" }, true));
    await waitFor(() =>
      expect(fetchQueue.mock.calls.map(([path]) => path)).toContain(
        "/api/portfolio/achievements",
      ),
    );
  });

  it("exposes the validated account id without inferring it outside its provider", () => {
    function AuthenticatedScope() {
      return <p>{useShellAuthenticatedUserId() ?? "Sem titular confirmado"}</p>;
    }
    const scope = render(<AuthenticatedScope />);
    expect(screen.getByText("Sem titular confirmado")).toBeTruthy();
    scope.rerender(
      <ShellUserProvider user={{ ...admin, id: "synthetic-owner" }}>
        <AuthenticatedScope />
      </ShellUserProvider>,
    );
    expect(screen.getByText("synthetic-owner")).toBeTruthy();
  });

  it("passes account authenticator status only outside support view", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockImplementation(async () =>
          Response.json({ supportView: null, targets: [] }),
        ),
    );
    navigation.pathname = "/admin";
    const user = userEvent.setup();
    renderShell({ ...admin, authenticatorEnabled: true });
    await user.click(
      screen.getByRole("button", { name: "Abrir menu da conta" }),
    );
    await user.click(screen.getByRole("menuitem", { name: "Meu perfil" }));
    await user.click(screen.getByRole("tab", { name: "Segurança" }));
    expect(await screen.findByText("Ativada")).toBeTruthy();
    act(() =>
      window.dispatchEvent(
        new CustomEvent("admin-support-view-changed", {
          detail: {
            target: {
              id: "fixture",
              name: "Conta fictícia",
              email: "test@example.test",
            },
            expiresAt: new Date(Date.now() + 60000).toISOString(),
          },
        }),
      ),
    );
    expect(screen.queryByRole("button", { name: "Configurar" })).toBeNull();
  });

  it("shares inactive support mode with its page content for a regular user", () => {
    render(
      <ShellUserProvider user={regularUser}>
        <AppShell title="Carteira">
          <SupportModeProbe />
        </AppShell>
      </ShellUserProvider>,
    );

    expect(screen.getByText("Support mode: false")).toBeTruthy();
  });

  it("renders the authenticated identity and active navigation without fetching the session", async () => {
    navigation.pathname = "/carteira";
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderShell();

    expect(screen.getAllByText("Dashboard").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Finanças").length).toBeGreaterThan(0);
    expect(screen.getByRole("group", { name: "Investimentos" })).toBeTruthy();
    expect(screen.queryByText("Investimentos")).toBeNull();
    expect(screen.queryByRole("link", { name: "Conectar IA" })).toBeNull();
    expect(screen.getAllByText("David Silva").length).toBeGreaterThan(0);
    expect(screen.queryByText("Usuário autorizado")).toBeNull();
    expect(screen.queryByRole("link", { name: "Configurações" })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "Abrir menu da conta" }),
    ).toBeTruthy();
    await user.click(
      screen.getByRole("button", { name: "Abrir menu da conta" }),
    );
    expect(screen.getAllByText("david@example.com").length).toBeGreaterThan(0);
    expect(screen.getByRole("menuitem", { name: "Meu perfil" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "MCP" }).getAttribute("href")).toBe(
      "/mcp",
    );
    await user.keyboard("{Escape}");
    expect(
      screen
        .getAllByRole("link", { name: "Carteira" })
        .every((link) => link.getAttribute("aria-current") === "page"),
    ).toBe(true);
    expect(
      screen
        .getByRole("link", { name: "InvestLab, página inicial" })
        .getAttribute("href"),
    ).toBe("/");
    const symbol = screen.getByTestId("investlab-symbol");
    expect(symbol.getAttribute("aria-hidden")).toBe("true");
    const gradientIds = Array.from(
      symbol.querySelectorAll("linearGradient"),
    ).map((gradient) => gradient.id);
    const paintReferences = Array.from(
      symbol.querySelectorAll("[fill], [stroke]"),
    )
      .map(
        (shape) => shape.getAttribute("fill") ?? shape.getAttribute("stroke"),
      )
      .filter((paint) => paint?.startsWith("url(#"))
      .map((paint) => paint?.slice(5, -1));
    expect(paintReferences.length).toBeGreaterThan(0);
    paintReferences.forEach((id) => expect(gradientIds).toContain(id));
  });

  it("marks Finanças active for the new cash-flow route", () => {
    navigation.pathname = "/financas";
    renderShell();

    expect(
      screen
        .getAllByRole("link", { name: "Finanças" })
        .every((link) => link.getAttribute("aria-current") === "page"),
    ).toBe(true);
    expect(
      screen.getAllByRole("link", { name: "Aprender" }).length,
    ).toBeGreaterThan(0);
    expect(
      screen.queryByRole("button", { name: "Aprender e análises" }),
    ).toBeNull();
  });

  it("groups Investimentos accessibly without a visible heading or control", () => {
    navigation.pathname = "/analises/filtros";
    renderShell();
    const sidebar = screen.getByRole("complementary");
    expect(
      within(sidebar).getByRole("group", { name: "Investimentos" }),
    ).toBeTruthy();
    expect(within(sidebar).queryByText("Investimentos")).toBeNull();
    expect(
      within(sidebar).queryByRole("button", { name: "Investimentos" }),
    ).toBeNull();
    for (const name of ["Carteira", "Planejamento", "Estratégia", "Análises"]) {
      expect(within(sidebar).getByRole("link", { name })).toBeTruthy();
    }
    expect(
      within(sidebar)
        .getByRole("link", { name: "Análises" })
        .getAttribute("aria-current"),
    ).toBe("page");
  });

  it("collapses the whole desktop sidebar by keyboard and preserves the rail across route changes", async () => {
    const user = userEvent.setup();
    navigation.pathname = "/carteira";
    const view = renderShell();
    const sidebar = screen.getByRole("complementary");
    const toggle = within(sidebar).getByRole("button", {
      name: "Recolher menu lateral",
    });
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(toggle.getAttribute("aria-controls")).toBe(sidebar.id);
    toggle.focus();
    await user.keyboard("{Enter}");
    expect(document.activeElement).toBe(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(sidebar.className).toContain("w-[4.5rem]");
    expect(
      within(sidebar)
        .getByRole("link", { name: "Carteira" })
        .getAttribute("aria-current"),
    ).toBe("page");

    navigation.pathname = "/aprender";
    view.rerender(
      <ShellUserProvider user={regularUser}>
        <AppShell key="new-page" title="Aprender">
          <p>Conteúdo</p>
        </AppShell>
      </ShellUserProvider>,
    );
    const expand = within(screen.getByRole("complementary")).getByRole(
      "button",
      { name: "Expandir menu lateral" },
    );
    expect(expand.getAttribute("aria-expanded")).toBe("false");
    expect(
      screen
        .getByRole("link", { name: "Aprender" })
        .getAttribute("aria-current"),
    ).toBe("page");
    expand.focus();
    await user.keyboard(" ");
    expect(expand.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("complementary").className).toContain("w-64");
    expect(document.activeElement).toBe(expand);
  });

  it("lets an admin reopen the expanded sidebar and the admin group from the rail", async () => {
    navigation.pathname = "/carteira";
    const user = userEvent.setup();
    renderShell(admin);
    await user.click(
      screen.getByRole("button", { name: "Recolher menu lateral" }),
    );
    const adminShortcut = screen.getByRole("button", {
      name: "Expandir menu e abrir Administração",
    });
    adminShortcut.focus();
    await user.keyboard("{Enter}");
    expect(
      screen
        .getByRole("button", { name: "Recolher menu lateral" })
        .getAttribute("aria-expanded"),
    ).toBe("true");
    expect(screen.getByRole("button", { name: "Administração" })).toBe(
      adminShortcut,
    );
    expect(document.activeElement).toBe(adminShortcut);
    expect(
      screen.getByRole("link", { name: "Pessoas e acessos" }),
    ).toBeTruthy();
  });

  it("shows the active administration location when the sidebar is collapsed", async () => {
    navigation.pathname = "/admin/usuarios";
    const user = userEvent.setup();
    renderShell(admin);
    await user.click(
      screen.getByRole("button", { name: "Recolher menu lateral" }),
    );
    const shortcut = screen.getByRole("button", {
      name: "Expandir menu e abrir Administração",
    });
    expect(shortcut.getAttribute("aria-current")).toBe("location");
    expect(shortcut.className).toContain("bg-sidebar-accent");
    shortcut.focus();
    await user.keyboard("{Enter}");
    expect(
      screen
        .getByRole("link", { name: "Pessoas e acessos" })
        .getAttribute("aria-current"),
    ).toBe("page");
  });

  it("closes the mobile menu after choosing an investment link", async () => {
    navigation.pathname = "/financas";
    const user = userEvent.setup();
    renderShell();
    await user.click(screen.getByRole("button", { name: "Abrir menu" }));
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("group", { name: "Investimentos" }),
    ).toBeTruthy();
    expect(within(dialog).queryByText("Investimentos")).toBeNull();
    expect(
      within(dialog).queryByRole("button", { name: "Investimentos" }),
    ).toBeNull();
    expect(
      within(dialog).queryByRole("button", { name: /menu lateral/ }),
    ).toBeNull();
    expect(
      within(dialog).queryByRole("button", { name: "Administração" }),
    ).toBeNull();
    await user.click(within(dialog).getByRole("link", { name: "Carteira" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("closes the mobile menu from the brand even on the dashboard", async () => {
    navigation.pathname = "/dashboard";
    const user = userEvent.setup();
    renderShell();
    await user.click(screen.getByRole("button", { name: "Abrir menu" }));
    const dialog = await screen.findByRole("dialog");
    const brand = within(dialog).getByRole("link", {
      name: "InvestLab, página inicial",
    });
    expect(brand.getAttribute("href")).toBe("/dashboard");
    brand.focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps Finanças active on nested cash-flow routes in desktop and mobile navigation", () => {
    navigation.pathname = "/financas/lancamentos";
    renderShell();

    expect(
      screen
        .getAllByRole("link", { name: "Finanças" })
        .every((link) => link.getAttribute("aria-current") === "page"),
    ).toBe(true);
    expect(
      screen.getAllByRole("navigation", { name: "Navegação principal" }),
    ).toHaveLength(1);
  });

  it("uses the semantic high-contrast sidebar surface and visible focus ring", () => {
    navigation.pathname = "/carteira";
    renderShell();

    const sidebar = screen.getByRole("complementary");
    expect(sidebar.className).toContain("bg-sidebar-background");
    expect(sidebar.className).toContain("text-sidebar-foreground");
    expect(sidebar.className).toContain("border-sidebar-border");
    expect(
      screen.getAllByRole("link", { name: "Carteira" })[0].className,
    ).toContain("focus-visible:ring-sidebar-ring");
  });

  it("groups administration in a disclosure for admins and keeps the current route open", () => {
    navigation.pathname = "/admin/usuarios";
    renderShell(admin);

    expect(
      screen.getAllByRole("button", { name: "Administração" }).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByRole("link", { name: "Pessoas e acessos" }).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByRole("link", { name: "Landing page" }).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: "Demonstração" })).toBeNull();
    expect(
      screen.getAllByRole("link", { name: "Fontes de dados" }),
    ).toHaveLength(1);
    expect(
      screen
        .getAllByRole("link", { name: "Pessoas e acessos" })
        .every((link) => link.getAttribute("aria-current") === "page"),
    ).toBe(true);
  });

  it("allows an admin to open the administration disclosure from another route", async () => {
    navigation.pathname = "/carteira";
    const user = userEvent.setup();
    renderShell(admin);

    expect(
      screen.queryByRole("link", { name: "Pessoas e acessos" }),
    ).toBeNull();
    await user.click(screen.getByRole("button", { name: "Administração" }));
    expect(
      screen.getByRole("link", { name: "Pessoas e acessos" }),
    ).toBeTruthy();
  });

  it("keeps a manual admin expansion within the current route and collapses when leaving", async () => {
    const user = userEvent.setup();
    navigation.pathname = "/carteira";
    const view = renderShell(admin);
    const disclosure = screen.getByRole("button", { name: "Administração" });
    const rerender = () =>
      view.rerender(
        <ShellUserProvider user={admin}>
          <AppShell title="Conteúdo">
            <p>Conteúdo</p>
          </AppShell>
        </ShellUserProvider>,
      );
    await user.click(disclosure);
    expect(disclosure.getAttribute("aria-expanded")).toBe("true");
    rerender();
    expect(disclosure.getAttribute("aria-expanded")).toBe("true");
    navigation.pathname = "/admin/usuarios";
    rerender();
    expect(
      screen
        .getByRole("link", { name: "Pessoas e acessos" })
        .getAttribute("aria-current"),
    ).toBe("page");
    navigation.pathname = "/financas";
    rerender();
    expect(disclosure.getAttribute("aria-expanded")).toBe("false");
    navigation.pathname = "/carteira";
    rerender();
    expect(disclosure.getAttribute("aria-expanded")).toBe("false");
  });

  it("closes the mobile menu after choosing the users page", async () => {
    navigation.pathname = "/admin/usuarios";
    const user = userEvent.setup();
    renderShell(admin);

    await user.click(screen.getByRole("button", { name: "Abrir menu" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("link", { name: "Pessoas e acessos" }),
    );

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("shows the non-active users link in the mobile admin disclosure and closes after selection", async () => {
    navigation.pathname = "/carteira";
    const user = userEvent.setup();
    renderShell(admin);

    await user.click(screen.getByRole("button", { name: "Abrir menu" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: "Administração" }),
    );
    const usersLink = within(dialog).getByRole("link", {
      name: "Pessoas e acessos",
    });
    expect(usersLink.getAttribute("href")).toBe("/admin/usuarios");
    expect(usersLink.hasAttribute("aria-current")).toBe(false);

    await user.click(usersLink);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps MCP out of the sidebar for regular users without exposing administration", () => {
    navigation.pathname = "/analises/filtros";
    renderShell();
    expect(screen.queryByRole("button", { name: "Administração" })).toBeNull();
    expect(
      screen.queryByRole("link", { name: "Pessoas e acessos" }),
    ).toBeNull();
    expect(screen.queryByRole("link", { name: "Conectar IA" })).toBeNull();
    const links = screen.getAllByRole("link", { name: "Análises" });
    expect(links.length).toBeGreaterThan(0);
    expect(
      links.every((link) => link.getAttribute("aria-current") === "page"),
    ).toBe(true);
    expect(screen.queryByRole("button", { name: "Investimentos" })).toBeNull();
  });

  it("supports a null pathname while rendering navigation", () => {
    navigation.pathname = null;
    renderShell();
    expect(
      screen.getAllByRole("navigation", { name: "Navegação principal" }),
    ).toHaveLength(1);
  });

  it("explains when an expired beta account switches to read-only access", async () => {
    renderShell({ ...regularUser, betaExpiresAt: "2020-01-01T00:00:00.000Z" });

    expect(
      await screen.findByText(/Seu período de teste terminou/i),
    ).toBeTruthy();
    expect(screen.getByText(/as alterações estão pausadas/i)).toBeTruthy();
  });

  it("reschedules expiry checks when the beta period exceeds the browser timer limit", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    const expiry = new Date(Date.now() + 2_147_483_647 + 60_000).toISOString();
    const view = renderShell({ ...regularUser, betaExpiresAt: expiry });

    act(() => vi.advanceTimersByTime(2_147_483_647));

    expect(screen.queryByRole("status")).toBeNull();
    view.unmount();
  });

  it.each([
    ["null expiry", { ...regularUser, betaExpiresAt: null }],
    [
      "future expiry",
      { ...regularUser, betaExpiresAt: "2099-01-01T00:00:00.000Z" },
    ],
    ["administrator", { ...admin, betaExpiresAt: "2020-01-01T00:00:00.000Z" }],
  ])("does not show the read-only notice for %s", (_label, user) => {
    renderShell(user);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("falls back to the account email when the profile has no name", () => {
    navigation.pathname = "/";
    renderShell({ ...regularUser, name: "" });
    expect(screen.getAllByText("david@example.com").length).toBeGreaterThan(0);
  });

  it("updates the account identity in the header after saving a name", async () => {
    navigation.pathname = "/carteira";
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ ok: true, name: "Alex Silva", phone: null }),
        ),
    );
    const user = userEvent.setup();
    renderShell();

    await user.click(
      screen.getByRole("button", { name: "Abrir menu da conta" }),
    );
    await user.click(screen.getByRole("menuitem", { name: "Meu perfil" }));
    const name = screen.getByLabelText("Nome");
    await user.clear(name);
    await user.type(name, "Alex Silva");
    await user.click(screen.getByRole("button", { name: "Salvar perfil" }));

    await waitFor(() =>
      expect(screen.getAllByText("Alex Silva").length).toBeGreaterThan(0),
    );
  });

  it("requires the authenticated server identity provider", () => {
    expect(() =>
      render(
        <AppShell title="Carteira">
          <p>Conteúdo</p>
        </AppShell>,
      ),
    ).toThrow("AppShell precisa ser renderizado dentro de ShellUserProvider.");
  });

  it("supports the isolated brand symbol variant", () => {
    render(<BrandLogo symbolOnly />);
    expect(screen.getByTestId("investlab-symbol")).toBeTruthy();
    expect(screen.queryByText("InvestLab")).toBeNull();
  });
});

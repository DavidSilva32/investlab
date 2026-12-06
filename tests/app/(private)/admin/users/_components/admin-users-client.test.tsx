// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
import { AdminUsersClient } from "@/app/(private)/admin/users/_components/admin-users-client";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
describe("AdminUsersClient remaining action states", () => {
  it("shows accessible skeletons while loading without false empty states", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => undefined)),
    );

    render(<AdminUsersClient />);

    const accounts = screen.getByText("Carregando usuários…").parentElement;
    const invites = screen.getByText("Carregando: Convites").parentElement;
    expect(accounts?.getAttribute("aria-busy")).toBe("true");
    expect(invites?.getAttribute("aria-busy")).toBe("true");
    expect(screen.queryByText("Nenhum convite pendente.")).toBeNull();
  });

  it("shows populated access links without an empty-state message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({
          users: [],
          invitations: [
            {
              id: "invite-1",
              email: "new-person@example.com",
              status: "pending",
              expiresAt: "2026-12-31T00:00:00.000Z",
            },
          ],
          passwordResets: [],
          stats: {
            totalUsers: 0,
            activeUsers: 0,
            pendingUsers: 0,
            disabledUsers: 0,
            expiringTrials: 0,
            expiredTrials: 0,
            invitationsPending: 1,
          },
        }),
      ),
    );

    render(<AdminUsersClient />);

    expect(await screen.findByText("new-person@example.com")).toBeTruthy();
    expect(screen.queryByText("Nenhum registro.")).toBeNull();
  });

  it.each(["beta-a-vencer", "beta-vencido", "convites-pendentes"] as const)(
    "shows only the selected attention group (%s)",
    async (attentionFilter) => {
      const statsAsOf = new Date("2026-01-01T12:00:00Z").getTime();
      const common = {
        role: "USER",
        accountStatus: "ACTIVE",
        createdAt: "2025-12-01",
        betaActivatedAt: null,
        lastLoginAt: null,
        phone: null,
      };
      const users = [
        {
          ...common,
          id: "late",
          name: "Já venceu",
          email: "late@example.test",
          betaExpiresAt: "2026-01-01T12:00:00Z",
        },
        {
          ...common,
          id: "soon",
          name: "Vai vencer",
          email: "soon@example.test",
          betaExpiresAt: "2026-01-08T12:00:00Z",
        },
        {
          ...common,
          id: "far",
          name: "Mais adiante",
          email: "far@example.test",
          betaExpiresAt: "2026-01-08T12:00:00.001Z",
        },
        {
          ...common,
          id: "disabled",
          name: "Conta desativada",
          email: "disabled@example.test",
          accountStatus: "DISABLED",
          betaExpiresAt: "2026-01-08T12:00:00Z",
        },
        {
          ...common,
          id: "admin",
          name: "Conta administrativa",
          email: "admin@example.test",
          role: "ADMIN",
          betaExpiresAt: "2026-01-01T12:00:00Z",
        },
        {
          ...common,
          id: "pending",
          name: "Conta não ativada",
          email: "not-activated@example.test",
          accountStatus: "PENDING",
          betaExpiresAt: "2026-01-01T12:00:00Z",
        },
      ];
      const invitations = [
        {
          id: "i1",
          email: "pending@example.test",
          status: "pending",
          expiresAt: "2026-05-10",
        },
        {
          id: "i2",
          email: "other@example.test",
          status: "expired",
          expiresAt: "2025-12-31",
        },
      ];
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          Response.json({
            users,
            invitations,
            statsAsOf,
            passwordResets: [],
          }),
        ),
      );
      render(<AdminUsersClient attentionFilter={attentionFilter} />);
      const clear = screen.getByRole("link", { name: "Limpar filtro" });
      expect(clear.getAttribute("href")).toBe("/admin/usuarios");
      if (attentionFilter === "convites-pendentes") {
        expect(await screen.findByText("pending@example.test")).toBeTruthy();
        expect(screen.queryByText("other@example.test")).toBeNull();
      } else if (attentionFilter === "beta-a-vencer") {
        expect(await screen.findByText("Vai vencer")).toBeTruthy();
        expect(screen.queryByText("Já venceu")).toBeNull();
        expect(screen.queryByText("Mais adiante")).toBeNull();
        expect(screen.queryByText("Conta desativada")).toBeNull();
      } else {
        expect(await screen.findByText("Já venceu")).toBeTruthy();
        expect(screen.queryByText("Conta administrativa")).toBeNull();
        expect(screen.queryByText("Conta não ativada")).toBeNull();
        expect(screen.queryByText("Vai vencer")).toBeNull();
      }
    },
  );

  it("keeps a clear empty result when a linked pending invite has already been used", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ users: [], invitations: [], passwordResets: [] }),
        ),
    );
    render(<AdminUsersClient attentionFilter="convites-pendentes" />);
    expect(await screen.findByText("Nenhum convite pendente.")).toBeTruthy();
  });

  it("shows an empty account filter without replacing it with the full list", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ users: [], invitations: [], passwordResets: [] }),
        ),
    );
    render(<AdminUsersClient attentionFilter="beta-vencido" />);
    expect(await screen.findByText("Nenhum acesso neste filtro.")).toBeTruthy();
  });

  it("shows an inline load error, suppresses empty states, and retries", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce("load failed")
      .mockResolvedValueOnce(
        Response.json({ users: [], invitations: [], passwordResets: [] }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<AdminUsersClient />);
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Não foi possível carregar os usuários",
    );
    expect(screen.queryByText("Nenhum registro.")).toBeNull();
    expect(screen.queryByText("Nenhum usuário cadastrado.")).toBeNull();
    expect(toast.error).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(
      await screen.findByText("Nenhum usuário ou convite aguardando ativação."),
    ).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shows operation feedback for a failed invitation", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ users: [], invitations: [], passwordResets: [] }),
      )
      .mockRejectedValueOnce("invite failed");
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<AdminUsersClient />);
    await screen.findByText("Nenhum usuário ou convite aguardando ativação.");
    await user.type(
      screen.getByLabelText("E-mail da pessoa convidada"),
      "person@example.com",
    );
    await user.click(screen.getByRole("button", { name: /Gerar convite/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("revokes a pending assisted reset and refreshes the list", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          users: [],
          invitations: [],
          passwordResets: [
            {
              id: "reset-1",
              email: "person@example.com",
              status: "pending",
              expiresAt: "2026-12-31",
            },
          ],
        }),
      )
      .mockResolvedValueOnce(Response.json({ ok: true }))
      .mockResolvedValueOnce(
        Response.json({ users: [], invitations: [], passwordResets: [] }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<AdminUsersClient />);
    await user.click(
      screen.getByRole("button", { name: "Ferramentas de suporte" }),
    );
    await screen.findAllByText("person@example.com");
    await user.click(screen.getByRole("button", { name: "Revogar" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenNthCalledWith(
        2,
        "/api/admin/password-resets/reset-1",
        { method: "DELETE" },
      ),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Link revogado."),
    );
    await waitFor(() =>
      expect(screen.queryByText("person@example.com")).toBeNull(),
    );
  });

  it("shows fallback feedback when a revocation rejects with a non-Error value", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          users: [],
          invitations: [
            {
              id: "invite-1",
              email: "person@example.com",
              status: "pending",
              expiresAt: "2026-12-31",
            },
          ],
          passwordResets: [],
        }),
      )
      .mockRejectedValueOnce("delete failed");
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<AdminUsersClient />);
    await screen.findAllByText("person@example.com");
    await user.click(screen.getByRole("button", { name: "Revogar" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(expect.any(String)),
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("AdminUsersClient error and link operations", () => {
  it("handles failed loading, invite, and revocation requests", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ message: "Falha ao carregar contas" }, { status: 500 }),
      )
      .mockResolvedValueOnce(
        Response.json({
          users: [
            {
              id: "admin-1",
              name: "Admin",
              email: "admin@example.com",
              role: "ADMIN",
              createdAt: "2026-01-01",
            },
          ],
          invitations: [
            {
              id: "invite-1",
              email: "pending@example.com",
              status: "pending",
              expiresAt: "2026-12-31",
            },
            {
              id: "invite-2",
              email: "other@example.com",
              status: "custom status",
              expiresAt: "2026-12-31",
            },
          ],
          passwordResets: [],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({ message: "Convite recusado" }, { status: 400 }),
      )
      .mockResolvedValueOnce(
        Response.json({ message: "Revogação recusada" }, { status: 409 }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<AdminUsersClient />);

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Falha ao carregar contas",
    );
    expect(toast.error).not.toHaveBeenCalled();
    await user.click(
      screen.getByRole("button", {
        name: "Tentar novamente",
      }),
    );
    expect(await screen.findByText("Administrador")).toBeTruthy();
    expect(screen.getAllByText("pending@example.com")).toHaveLength(1);
    expect(screen.getByText(/custom status/)).toBeTruthy();
    await user.type(
      screen.getByLabelText("E-mail da pessoa convidada"),
      "person@example.com",
    );
    await user.click(screen.getByRole("button", { name: /Gerar convite/ }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Convite recusado"),
    );
    await user.click(screen.getByRole("button", { name: "Revogar" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Revogação recusada"),
    );
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/admin/invitations/invite-1",
      { method: "DELETE" },
    );
  });

  it("copies issued invitation links and shows a manual-copy fallback", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ users: [], invitations: [], passwordResets: [] }),
      )
      .mockResolvedValueOnce(
        Response.json({ url: "/convite/copy-token" }, { status: 201 }),
      )
      .mockResolvedValueOnce(
        Response.json({ users: [], invitations: [], passwordResets: [] }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const writeText = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    render(<AdminUsersClient />);
    await screen.findByText("Nenhum usuário ou convite aguardando ativação.");
    await user.type(
      screen.getByLabelText("E-mail da pessoa convidada"),
      "person@example.com",
    );
    await user.click(screen.getByRole("button", { name: /Gerar convite/ }));
    await screen.findByDisplayValue(/copy-token/);
    await user.click(screen.getByRole("button", { name: "Copiar link" }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(
        `${window.location.origin}/convite/copy-token`,
      ),
    );
    expect(toast.success).toHaveBeenCalledWith("Link copiado.");
    writeText.mockRejectedValueOnce(new Error("clipboard denied"));
    await user.click(screen.getByRole("button", { name: "Copiar link" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(expect.any(String)),
    );
  });
});

describe("AdminUsersClient administration overview", () => {
  it("does not report zero metrics when the overview request fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue("load failed"));
    render(<AdminUsersClient initialTab="overview" />);

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(
      screen.getByText("Não foi possível carregar os indicadores de acesso."),
    ).toBeTruthy();
  });

  it("shows source-backed account and beta metrics with a direct link to people management", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({
          users: [],
          invitations: [],
          passwordResets: [],
          stats: {
            totalUsers: 8,
            activeUsers: 5,
            pendingUsers: 1,
            disabledUsers: 2,
            expiringTrials: 1,
            expiredTrials: 2,
            invitationsPending: 3,
          },
        }),
      ),
    );
    render(<AdminUsersClient initialTab="overview" />);

    expect(await screen.findByText("Visão geral")).toBeTruthy();
    expect(screen.getByText("Pendências do beta")).toBeTruthy();
    expect(screen.getByText("Pessoas cadastradas")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Gerenciar pessoas e acessos" })
        .getAttribute("href"),
    ).toBe("/admin/usuarios");
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.queryByText("JORNADA DO PARTICIPANTE")).toBeNull();
    expect(screen.queryByText(/assinantes pagos/i)).toBeNull();
  });
});
describe("AdminUsersClient", () => {
  it("reloads the administration data from the refresh action", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ users: [], invitations: [], passwordResets: [] }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    const { container } = render(<AdminUsersClient />);

    await screen.findByText("Nenhum usuário ou convite aguardando ativação.");
    expect(container.firstElementChild?.className).toContain("w-full");
    expect(container.firstElementChild?.className).not.toContain("max-w-5xl");
    await user.click(
      screen.getByRole("button", {
        name: "Atualizar lista de usuários e links",
      }),
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it("lists users and pending/used invitation states without showing tokens", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          users: [
            {
              id: "u1",
              name: "Ana",
              email: "ana@example.com",
              role: "USER",
              createdAt: "2026-01-01",
            },
          ],
          invitations: [
            {
              id: "i1",
              email: "bia@example.com",
              status: "pending",
              expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
            },
            {
              id: "i2",
              email: "caio@example.com",
              status: "used",
              expiresAt: "2026-01-01",
            },
          ],
          passwordResets: [
            {
              id: "r1",
              email: "ana@example.com",
              status: "expired",
              expiresAt: "2026-01-01",
            },
          ],
        }),
      ),
    );
    render(<AdminUsersClient />);
    expect(
      (await screen.findAllByText("ana@example.com")).length,
    ).toBeGreaterThan(0);
    expect(screen.getByText(/Pendente/)).toBeTruthy();
    expect(screen.getByText(/Utilizado/)).toBeTruthy();
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Ferramentas de suporte" }));
    expect(screen.getByText(/Expirado/)).toBeTruthy();
    expect(screen.queryByText(/tokenHash|secret/i)).toBeNull();
  });

  it("issues an invitation and exposes its individual link only in the current page state", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ users: [], invitations: [], passwordResets: [] }),
      )
      .mockResolvedValueOnce(
        Response.json({ url: "/convite/one-time-token" }, { status: 201 }),
      )
      .mockResolvedValueOnce(
        Response.json({ users: [], invitations: [], passwordResets: [] }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<AdminUsersClient />);
    await screen.findByText("Nenhum usuário ou convite aguardando ativação.");
    await user.type(
      screen.getByLabelText("E-mail da pessoa convidada"),
      "person@example.com",
    );
    await user.click(screen.getByRole("button", { name: /Gerar convite/ }));
    expect(
      await screen.findByDisplayValue(/convite\/one-time-token/),
    ).toBeTruthy();
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/admin/users",
      expect.objectContaining({ method: "POST" }),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        expect.stringContaining("Link gerado"),
      ),
    );
  });

  it("creates assisted password-reset links and keeps previously issued raw links out of the list", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ users: [], invitations: [], passwordResets: [] }),
      )
      .mockResolvedValueOnce(
        Response.json(
          { url: "/redefinir-senha/secret-reset" },
          { status: 201 },
        ),
      )
      .mockResolvedValueOnce(
        Response.json({
          users: [],
          invitations: [],
          passwordResets: [
            {
              id: "r1",
              email: "person@example.com",
              status: "pending",
              expiresAt: "2026-12-31",
            },
          ],
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<AdminUsersClient />);
    await screen.findByText("Nenhum usuário ou convite aguardando ativação.");
    await user.click(
      screen.getByRole("button", { name: "Ferramentas de suporte" }),
    );
    await user.type(
      screen.getByLabelText(/E-mail da conta cuja identidade foi confirmada/),
      "person@example.com",
    );
    await user.click(
      screen.getByRole("button", { name: /Gerar link para redefinir senha/ }),
    );
    expect(
      await screen.findByDisplayValue(/redefinir-senha\/secret-reset/),
    ).toBeTruthy();
    expect(screen.getByText("Links de redefinição de senha")).toBeTruthy();
  });

  it("updates a user's name through the admin API and reloads the list", async () => {
    const accountData = {
      users: [
        {
          id: "user-1",
          name: "Ana Souza",
          email: "ana@example.com",
          role: "USER",
          accountStatus: "ACTIVE",
          lastLoginAt: "2026-10-15T12:00:00.000Z",
          createdAt: "2026-09-01T12:00:00.000Z",
        },
      ],
      invitations: [],
      passwordResets: [],
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json(accountData))
      .mockResolvedValueOnce(Response.json({ ok: true }))
      .mockResolvedValueOnce(Response.json(accountData));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<AdminUsersClient />);

    await user.click(
      await screen.findByRole("button", { name: "Ações para ana@example.com" }),
    );
    await user.click(screen.getByRole("menuitem", { name: "Editar nome" }));
    const nameInput = screen.getByRole("textbox", { name: "Nome" });
    await user.clear(nameInput);
    await user.type(nameInput, "Ana Silva");
    await user.click(screen.getByRole("button", { name: "Salvar nome" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenNthCalledWith(
        2,
        "/api/admin/users/user-1",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ name: "Ana Silva" }),
        }),
      ),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Conta atualizada."),
    );
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("keeps the edit dialog open and shows server feedback when an update fails", async () => {
    const accountData = {
      users: [
        {
          id: "user-1",
          name: "Ana Souza",
          email: "ana@example.com",
          role: "USER",
          accountStatus: "PENDING",
          lastLoginAt: null,
          createdAt: "2026-09-01T12:00:00.000Z",
        },
      ],
      invitations: [],
      passwordResets: [],
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json(accountData))
      .mockResolvedValueOnce(
        Response.json(
          { message: "O último administrador não pode ser removido." },
          { status: 409 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<AdminUsersClient />);

    await user.click(
      await screen.findByRole("button", { name: "Ações para ana@example.com" }),
    );
    await user.click(screen.getByRole("menuitem", { name: "Editar nome" }));
    const nameInput = screen.getByRole("textbox", { name: "Nome" });
    await user.clear(nameInput);
    await user.type(nameInput, "Ana Silva");
    await user.click(screen.getByRole("button", { name: "Salvar nome" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "O último administrador não pode ser removido.",
      ),
    );
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("uses a safe fallback when an update request rejects with a non-Error", async () => {
    const accountData = {
      users: [
        {
          id: "user-1",
          name: "Ana Souza",
          email: "ana@example.com",
          role: "USER",
          accountStatus: "ACTIVE",
          lastLoginAt: null,
          createdAt: "2026-09-01T12:00:00.000Z",
        },
      ],
      invitations: [],
      passwordResets: [],
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json(accountData))
      .mockRejectedValueOnce("network failure");
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<AdminUsersClient />);

    await user.click(
      await screen.findByRole("button", { name: "Ações para ana@example.com" }),
    );
    await user.click(screen.getByRole("menuitem", { name: "Editar nome" }));
    await user.clear(screen.getByRole("textbox", { name: "Nome" }));
    await user.type(screen.getByRole("textbox", { name: "Nome" }), "Ana Silva");
    await user.click(screen.getByRole("button", { name: "Salvar nome" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledOnce());
    expect(toast.error).toHaveBeenCalledWith(
      "Não foi possível atualizar esta conta.",
    );
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("deletes an account with email confirmation and reloads the list", async () => {
    const accountData = {
      users: [
        {
          id: "user-1",
          name: "Ana Souza",
          email: "ana@example.com",
          role: "USER",
          accountStatus: "ACTIVE",
          createdAt: "2026-09-01T12:00:00.000Z",
        },
      ],
      invitations: [],
      passwordResets: [],
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json(accountData))
      .mockResolvedValueOnce(Response.json({ ok: true }))
      .mockResolvedValueOnce(
        Response.json({ users: [], invitations: [], passwordResets: [] }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<AdminUsersClient />);

    await user.click(
      await screen.findByRole("button", { name: "Ações para ana@example.com" }),
    );
    await user.click(
      screen.getByRole("menuitem", { name: "Excluir conta e dados" }),
    );
    await user.type(
      screen.getByRole("textbox", {
        name: "Para confirmar, digite ana@example.com",
      }),
      "ana@example.com",
    );
    await user.click(
      screen.getByRole("button", { name: "Excluir definitivamente" }),
    );

    await waitFor(() =>
      expect(fetchMock).toHaveBeenNthCalledWith(
        2,
        "/api/admin/users/user-1",
        expect.objectContaining({
          method: "DELETE",
          body: JSON.stringify({ confirmEmail: "ana@example.com" }),
        }),
      ),
    );
    expect(toast.success).toHaveBeenCalledWith(
      "Conta e dados associados foram excluídos.",
    );
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("keeps the delete dialog open and preserves a safe server message", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          users: [
            {
              id: "user-1",
              name: "Ana Souza",
              email: "ana@example.com",
              role: "USER",
              createdAt: "2026-09-01T12:00:00.000Z",
            },
          ],
          invitations: [],
          passwordResets: [],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({ message: "Conta protegida." }, { status: 409 }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<AdminUsersClient />);

    await user.click(
      await screen.findByRole("button", { name: "Ações para ana@example.com" }),
    );
    await user.click(
      screen.getByRole("menuitem", { name: "Excluir conta e dados" }),
    );
    await user.type(
      screen.getByRole("textbox", {
        name: "Para confirmar, digite ana@example.com",
      }),
      "ana@example.com",
    );
    await user.click(
      screen.getByRole("button", { name: "Excluir definitivamente" }),
    );

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Conta protegida."),
    );
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("uses a localized fallback when account deletion fails unexpectedly", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          users: [
            {
              id: "user-1",
              name: "Ana Souza",
              email: "ana@example.com",
              role: "USER",
              createdAt: "2026-09-01T12:00:00.000Z",
            },
          ],
          invitations: [],
          passwordResets: [],
        }),
      )
      .mockRejectedValueOnce(new Error("network details must not be shown"));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<AdminUsersClient />);

    await user.click(
      await screen.findByRole("button", { name: "Ações para ana@example.com" }),
    );
    await user.click(
      screen.getByRole("menuitem", { name: "Excluir conta e dados" }),
    );
    await user.type(
      screen.getByRole("textbox", {
        name: "Para confirmar, digite ana@example.com",
      }),
      "ana@example.com",
    );
    await user.click(
      screen.getByRole("button", { name: "Excluir definitivamente" }),
    );

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Não foi possível excluir esta conta.",
      ),
    );
    expect(toast.error).not.toHaveBeenCalledWith(
      "network details must not be shown",
    );
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});

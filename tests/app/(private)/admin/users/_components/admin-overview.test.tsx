// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  AdminOverview,
  type AdminStats,
} from "@/app/(private)/admin/users/_components/admin-overview";

afterEach(cleanup);

const stats: AdminStats = {
  totalUsers: 12,
  weeklySignups: [
    { weekStart: "2026-10-19", count: 1 },
    { weekStart: "2026-10-26", count: 0 },
    { weekStart: "2026-11-02", count: 0 },
    { weekStart: "2026-11-09", count: 0 },
    { weekStart: "2026-11-16", count: 0 },
    { weekStart: "2026-11-23", count: 2 },
    { weekStart: "2026-11-30", count: 0 },
    { weekStart: "2026-12-07", count: 1 },
  ],
  activeUsers: 8,
  pendingUsers: 2,
  disabledUsers: 2,
  expiringTrials: 3,
  expiredTrials: 1,
  invitationsPending: 4,
};

describe("AdminOverview", () => {
  it("shows only useful account totals and directs the admin to the people list", () => {
    render(<AdminOverview stats={stats} loading={false} />);

    expect(screen.getByRole("heading", { name: "Visão geral" })).toBeTruthy();
    expect(
      screen.getByRole("region", { name: "Resumo de pessoas e acessos" }),
    ).toBeTruthy();
    expect(
      screen.getByText("Pessoas cadastradas").parentElement?.textContent,
    ).toContain("12");
    expect(
      screen.getByText("Contas ativas").parentElement?.textContent,
    ).toContain("8");
    for (const [name, href] of [
      [
        "4 convites pendentes",
        "/admin/usuarios?pendencia=convites-pendentes#convites",
      ],
      [
        "3 acessos vencem nos próximos 7 dias",
        "/admin/usuarios?pendencia=beta-a-vencer#usuarios",
      ],
      ["1 acesso vencido", "/admin/usuarios?pendencia=beta-vencido#usuarios"],
    ]) {
      expect(screen.getByRole("link", { name }).getAttribute("href")).toBe(
        href,
      );
    }
    expect(
      screen
        .getByRole("link", { name: "Gerenciar pessoas e acessos" })
        .getAttribute("href"),
    ).toBe("/admin/usuarios");
    expect(screen.queryByText("JORNADA DO PARTICIPANTE")).toBeNull();
    expect(screen.queryByText("Estado das contas")).toBeNull();
  });

  it("shows aggregate signups, readable counts, and the current partial week", () => {
    render(<AdminOverview stats={stats} loading={false} />);
    expect(screen.getByText("Novas contas por semana")).toBeTruthy();
    expect(screen.getByText("no período").parentElement?.textContent).toBe(
      "4 no período",
    );
    const weeks = screen.getByRole("list", { name: /Cadastros por semana/ });
    expect(within(weeks).getAllByRole("listitem")).toHaveLength(8);
    expect(within(weeks).getByText("Semana de 30/11: 0")).toBeTruthy();
    expect(
      within(weeks).getByText("Semana de 07/12 (em andamento): 1"),
    ).toBeTruthy();
    expect(weeks.textContent).not.toContain("@");
  });

  it("keeps a visible zero total without an empty chart", () => {
    render(
      <AdminOverview
        stats={{
          ...stats,
          weeklySignups: stats.weeklySignups.map((week) => ({
            ...week,
            count: 0,
          })),
        }}
        loading={false}
      />,
    );
    expect(screen.getByText("no período").parentElement?.textContent).toBe(
      "0 no período",
    );
    expect(
      screen.getByText("Nenhuma conta cadastrada no período."),
    ).toBeTruthy();
    expect(
      screen.queryByRole("list", { name: /Cadastros por semana/ }),
    ).toBeNull();
  });

  it("distinguishes loading, unavailable metrics, and no access attention", () => {
    const { rerender } = render(
      <AdminOverview stats={undefined} loading={true} />,
    );
    expect(screen.getByRole("status").textContent).toContain(
      "Consultando acessos…",
    );
    expect(
      screen
        .getByRole("region", { name: "Resumo de pessoas e acessos" })
        .getAttribute("aria-busy"),
    ).toBe("true");

    rerender(<AdminOverview stats={undefined} loading={false} />);
    expect(
      screen.getByText("Não foi possível carregar os indicadores de acesso."),
    ).toBeTruthy();
    expect(screen.getByText("Histórico indisponível.")).toBeTruthy();

    rerender(
      <AdminOverview
        stats={{
          ...stats,
          expiringTrials: 0,
          expiredTrials: 0,
          invitationsPending: 0,
        }}
        loading={false}
      />,
    );
    expect(screen.getByText("Nenhuma pendência do beta agora.")).toBeTruthy();

    rerender(
      <AdminOverview
        stats={{ ...stats, invitationsPending: 0 }}
        loading={false}
      />,
    );
    expect(screen.queryByRole("link", { name: /convite/ })).toBeNull();

    rerender(
      <AdminOverview
        stats={{
          ...stats,
          invitationsPending: 1,
          expiringTrials: 1,
          expiredTrials: 2,
        }}
        loading={false}
      />,
    );
    expect(
      screen.getByRole("link", { name: "1 convite pendente" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "1 acesso vence nos próximos 7 dias" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "2 acessos vencidos" }),
    ).toBeTruthy();
  });

  it("uses zero when a partially returned metric is absent", () => {
    render(
      <AdminOverview
        stats={{
          ...stats,
          totalUsers: undefined as unknown as number,
          invitationsPending: undefined as unknown as number,
        }}
        loading={false}
      />,
    );

    expect(
      screen.getByText("Pessoas cadastradas").parentElement?.textContent,
    ).toContain("0");
    expect(screen.queryByRole("link", { name: /convite/ })).toBeNull();
  });
});

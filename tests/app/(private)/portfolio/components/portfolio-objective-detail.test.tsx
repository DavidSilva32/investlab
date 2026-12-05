// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PortfolioObjectiveDetail } from "@/app/(private)/portfolio/_components/portfolio-objective-detail";
import type { PortfolioObjective } from "@/app/(private)/portfolio/_components/portfolio-objective-card";

const ownerReserveId = "be4f311c-aaec-445c-8bcf-d528b166e174";

Object.defineProperty(globalThis, "ResizeObserver", {
  configurable: true,
  value: class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
});

Object.defineProperty(HTMLElement.prototype, "hasPointerCapture", {
  configurable: true,
  value: () => false,
});
Object.defineProperty(HTMLElement.prototype, "setPointerCapture", {
  configurable: true,
  value: () => undefined,
});
Object.defineProperty(HTMLElement.prototype, "releasePointerCapture", {
  configurable: true,
  value: () => undefined,
});

const objective: PortfolioObjective = {
  id: "trip",
  kind: "CUSTOM",
  name: "Viagem",
  targetAmount: 1000,
  monthlyPlannedAmount: 150,
  currentValue: null,
  remainingAmount: null,
  progressPercent: null,
};

describe("PortfolioObjectiveDetail", () => {
  afterEach(cleanup);

  it("shows no inferred balance and opens the personal objective edit action", async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    render(
      <PortfolioObjectiveDetail
        objective={objective}
        onEdit={onEdit}
        onConfigureReserve={vi.fn()}
      />,
    );

    expect(screen.getByText("Saldo não informado")).toBeTruthy();
    expect(
      screen.getByText(/intenção pessoal, não uma obrigação/),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Gerenciar posições" }),
    ).toBeNull();
    await user.click(screen.getByRole("button", { name: "Editar objetivo" }));
    expect(onEdit).toHaveBeenCalledOnce();
  });

  it("exposes Definir meta without advanced options for an unconfigured reserve", async () => {
    const user = userEvent.setup();
    const onConfigureReserve = vi.fn();
    render(
      <PortfolioObjectiveDetail
        objective={{
          ...objective,
          id: ownerReserveId,
          kind: "RESERVE",
          name: "Reserva",
          targetAmount: null,
          remainingAmount: null,
          progressPercent: null,
        }}
        onEdit={vi.fn()}
        onConfigureReserve={onConfigureReserve}
      />,
    );

    expect(
      screen.queryByRole("button", { name: "Gerenciar posições" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Opções avançadas" }),
    ).toBeNull();
    const configure = screen.getByRole("button", { name: "Definir meta" });
    expect(screen.getByText("Não configurada").parentElement).toBe(
      configure.parentElement,
    );
    await user.tab();
    expect(document.activeElement).toBe(configure);
    await user.keyboard("{Enter}");
    expect(onConfigureReserve).toHaveBeenCalledOnce();
    expect(screen.getByText("Não configurada")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Editar objetivo" }),
    ).toBeNull();
  });

  it("shows the observed reserve balance as current and marks its meta as reached", () => {
    render(
      <PortfolioObjectiveDetail
        objective={{
          ...objective,
          id: ownerReserveId,
          kind: "RESERVE",
          name: "Reserva",
          targetAmount: 55800,
          currentValue: 56042.48,
          remainingAmount: 0,
          progressPercent: 100,
          balanceTracking: {
            observedAmountCents: "5604248",
            observedOn: "2026-11-14",
          },
        }}
        onEdit={vi.fn()}
        onConfigureReserve={vi.fn()}
      />,
    );

    expect(screen.getByText("Saldo atual da Reserva")).toBeTruthy();
    const editMeta = screen.getByRole("button", { name: "Editar meta" });
    expect(screen.getByText(/R\$\s*55\.800,00/u).parentElement).toBe(
      editMeta.parentElement,
    );
    expect(screen.getByText("Atualizar saldo da Reserva")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Definir meta" })).toBeNull();
    expect(screen.getByRole("button", { name: "Salvar saldo" })).toBeTruthy();
    expect(screen.getByText(/R\$\s*56\.042,48/u)).toBeTruthy();
    expect(screen.getByText("Informado em 14/11/2026")).toBeTruthy();
    expect(screen.getByText("Meta atingida")).toBeTruthy();
    expect(screen.queryByText("Usado na meta")).toBeNull();
    expect(screen.queryByText(/Falta R\$/)).toBeNull();
    expect(screen.queryByText(/R\$\s*50\.459,11/u)).toBeNull();
  });

  it("preserves an unformatted observed date when it cannot be split", () => {
    render(
      <PortfolioObjectiveDetail
        objective={{
          ...objective,
          id: ownerReserveId,
          kind: "RESERVE",
          name: "Reserva",
          balanceTracking: {
            observedAmountCents: "50000",
            observedOn: "2026",
          },
        }}
        onEdit={vi.fn()}
        onConfigureReserve={vi.fn()}
      />,
    );

    expect(screen.getByText("Informado em 2026")).toBeTruthy();
  });

  it("explains when an objective has no configured financial target", () => {
    render(
      <PortfolioObjectiveDetail
        objective={{
          ...objective,
          targetAmount: null,
          remainingAmount: null,
          progressPercent: null,
        }}
        onEdit={vi.fn()}
        onConfigureReserve={vi.fn()}
      />,
    );

    expect(screen.getByText("Sem meta financeira")).toBeTruthy();
    expect(
      screen.getByText(
        "Acompanha o saldo informado, sem cálculo de progresso ou meta.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/Falta/)).toBeNull();
  });

  it("labels long-term and personal goals in their detail view", () => {
    const { rerender } = render(
      <PortfolioObjectiveDetail
        objective={{ ...objective, purpose: "LONG_TERM_INVESTMENT" }}
        onEdit={vi.fn()}
        onConfigureReserve={vi.fn()}
      />,
    );
    expect(screen.getByText("Investimento de longo prazo")).toBeTruthy();
    expect(screen.getByText("Saldo não informado")).toBeTruthy();

    rerender(
      <PortfolioObjectiveDetail
        objective={{ ...objective, purpose: "PERSONAL_GOAL" }}
        onEdit={vi.fn()}
        onConfigureReserve={vi.fn()}
      />,
    );
    expect(screen.getByText("Objetivo pessoal")).toBeTruthy();
  });

  it("supports the optional balance-save action when it is omitted", async () => {
    const user = userEvent.setup();
    render(
      <PortfolioObjectiveDetail
        objective={objective}
        onEdit={vi.fn()}
        onConfigureReserve={vi.fn()}
      />,
    );

    await user.type(screen.getByLabelText("Saldo observado de Viagem"), "50");
    await user.click(screen.getByRole("button", { name: "Salvar saldo" }));

    expect(screen.getByLabelText("Saldo observado de Viagem")).toBeTruthy();
    expect(screen.queryByText(/Informe um valor entre/)).toBeNull();
  });

  it("links a personal objective to its planning scenario", () => {
    render(
      <PortfolioObjectiveDetail
        objective={objective}
        onEdit={vi.fn()}
        onConfigureReserve={vi.fn()}
      />,
    );
    expect(
      screen
        .getByRole("link", { name: "Planejar este objetivo" })
        .getAttribute("href"),
    ).toBe("/planejamento?objective=trip");
  });
  const dataForTimeline = {
    ...objective,
    targetAmount: 1000.01,
    currentValue: 250,
    remainingAmount: 750.01,
    balanceTracking: { observedAmountCents: "25000", observedOn: "2026-11-14" },
  };

  it("reveals a keyboard-accessible estimate from the dated observed balance only", async () => {
    const user = userEvent.setup();
    const onSaveBalance = vi.fn();
    render(
      <PortfolioObjectiveDetail
        objective={dataForTimeline}
        onEdit={vi.fn()}
        onConfigureReserve={vi.fn()}
        onSaveBalance={onSaveBalance}
      />,
    );
    const trigger = screen.getByRole("button", {
      name: "Simular prazo da meta",
    });
    expect(screen.queryByLabelText(/Aporte mensal para simular/)).toBeNull();
    trigger.focus();
    await user.keyboard("{Enter}");
    await user.tab();
    const input = screen.getByLabelText("Aporte mensal para simular (R$)");
    expect(document.activeElement).toBe(input);
    expect(input.getAttribute("value")).toBe("");
    await user.type(input, "250");
    expect(screen.getByRole("status").textContent).toBe(
      "Prazo estimado: 4 meses",
    );
    expect(screen.getByText(/saldo de 14\/11\/2026 e aportes/)).toBeTruthy();
    expect(onSaveBalance).not.toHaveBeenCalled();
  });

  it.each([
    ["750,01", "Prazo estimado: 1 mês"],
    ["1.200,00", "Prazo estimado: 1 mês"],
    ["0,01", "Prazo estimado: mais de 100 anos"],
    ["1.000.000.000.000", "Prazo estimado: 1 mês"],
  ])("supports a valid amount %s", async (value, estimate) => {
    const user = userEvent.setup();
    render(
      <PortfolioObjectiveDetail
        objective={dataForTimeline}
        onEdit={vi.fn()}
        onConfigureReserve={vi.fn()}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: "Simular prazo da meta" }),
    );
    await user.type(screen.getByLabelText(/Aporte mensal para simular/), value);
    expect(screen.getByRole("status").textContent).toBe(estimate);
  });

  it.each(["0", "-50", "250,001", "1.000.000.000.000,01"])(
    "rejects %s and reports no estimate",
    async (value) => {
      const user = userEvent.setup();
      render(
        <PortfolioObjectiveDetail
          objective={dataForTimeline}
          onEdit={vi.fn()}
          onConfigureReserve={vi.fn()}
        />,
      );
      await user.click(
        screen.getByRole("button", { name: "Simular prazo da meta" }),
      );
      const input = screen.getByLabelText(/Aporte mensal para simular/);
      await user.type(input, value);
      expect(input.getAttribute("aria-invalid")).toBe("true");
      expect(screen.getByText(/Informe de R\$ 0,01/)).toBeTruthy();
      expect(screen.getByRole("status").textContent).toBe("");
    },
  );

  it.each([
    [objective, /defina uma meta e informe/],
    [{ ...dataForTimeline, targetAmount: null }, /defina uma meta e informe/],
    [{ ...dataForTimeline, targetAmount: 250 }, /já alcança a meta/],
  ])(
    "shows a useful empty state instead of an input",
    async (example, expected) => {
      const user = userEvent.setup();
      render(
        <PortfolioObjectiveDetail
          objective={example}
          onEdit={vi.fn()}
          onConfigureReserve={vi.fn()}
        />,
      );
      await user.click(
        screen.getByRole("button", { name: "Simular prazo da meta" }),
      );
      expect(screen.getByText(expected)).toBeTruthy();
      expect(screen.queryByLabelText(/Aporte mensal para simular/)).toBeNull();
    },
  );
});

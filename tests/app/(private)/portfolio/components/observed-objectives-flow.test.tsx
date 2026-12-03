// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { PortfolioObjectives } from "@/app/(private)/portfolio/_components/portfolio-objectives";
import { QueryClientWrapper } from "../../../../utils/query-client-wrapper";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("saves only the entered balance and date for Viagem, then displays its updated progress", async () => {
  const objectiveId = "00000000-0000-4000-8000-000000000001";
  const objective = {
    id: objectiveId,
    kind: "CUSTOM",
    purpose: "PERSONAL_GOAL",
    name: "Viagem",
    targetAmount: 16000,
    monthlyPlannedAmount: null,
    currentValue: null,
    remainingAmount: null,
    progressPercent: null,
    balanceTracking: null,
  };
  const save = { objectiveId, amount: "12000.00", observedOn: "2026-11-15" };
  const loadPath = "/api/portfolio/objectives";
  const balancePath = "/api/portfolio/objectives/balance";
  let observed = false;
  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (path === loadPath && !init?.method) {
      return Response.json({
        objectives: [
          observed
            ? {
                ...objective,
                currentValue: 12000,
                remainingAmount: 4000,
                progressPercent: 75,
                balanceTracking: {
                  observedAmountCents: "1200000",
                  observedOn: save.observedOn,
                },
              }
            : objective,
        ],
      });
    }

    if (path === balancePath && init?.method === "PUT") {
      expect(JSON.parse(String(init.body))).toEqual(save);
      observed = true;
      return Response.json({ message: "Saldo atualizado." }, { status: 201 });
    }
    throw new Error(`Unexpected request: ${init?.method ?? "GET"} ${path}`);
  });
  vi.stubGlobal("fetch", fetchMock);

  const user = userEvent.setup();
  render(<PortfolioObjectives />, { wrapper: QueryClientWrapper });
  await user.click(
    await screen.findByRole("button", { name: "Abrir objetivo Viagem" }),
  );

  expect(screen.getByText("Saldo não informado", { exact: true })).toBeTruthy();
  expect(screen.queryByRole("progressbar")).toBeNull();

  const amount = screen.getByRole("textbox", {
    name: "Saldo observado de Viagem",
  });
  const date = screen.getByRole("textbox", { name: "Data-base" });
  await user.clear(amount);
  await user.type(amount, "1200000");
  await user.clear(date);
  await user.type(date, "15112026");
  await user.click(screen.getByRole("button", { name: "Salvar saldo" }));

  expect(await screen.findByText("R$ 12.000,00")).toBeTruthy();
  expect(screen.getByText("Informado em 15/11/2026")).toBeTruthy();
  expect(
    screen.getByRole("progressbar", { name: "Progresso de Viagem: 75%" }),
  ).toBeTruthy();
  expect(screen.getByText("Falta R$ 4.000,00")).toBeTruthy();
  expect(
    screen.queryByRole("button", { name: /gerenciar posições/i }),
  ).toBeNull();
  expect(
    fetchMock.mock.calls.map(([path, init]) => [path, init?.method]),
  ).toEqual([
    [loadPath, undefined],
    [balancePath, "PUT"],
    [loadPath, undefined],
  ]);
});

it("configures and reloads an owner-scoped Reserva through the stable navigation slug", async () => {
  const objectiveId = "be4f311c-aaec-445c-8bcf-d528b166e174";
  const objectivePath = "/api/portfolio/objectives";
  const settingsPath = "/api/emergency-reserve";
  const balancePath = "/api/portfolio/objectives/balance";
  const savedBalance = {
    objectiveId,
    amount: "1000.00",
    observedOn: "2026-11-15",
  };
  let configured = false;
  let observed = false;
  const fetchMock = vi.fn(async (path: string, init?: RequestInit) => {
    if (path === objectivePath && !init?.method) {
      return Response.json({
        objectives: [
          {
            id: objectiveId,
            kind: "RESERVE",
            purpose: "RESERVE",
            name: "Reserva de emergência",
            targetAmount: configured ? 3000 : null,
            monthlyPlannedAmount: null,
            currentValue: observed ? 1000 : null,
            remainingAmount: observed ? 2000 : null,
            progressPercent: observed ? 100 / 3 : null,
            balanceTracking: observed
              ? {
                  observedAmountCents: "100000",
                  observedOn: savedBalance.observedOn,
                }
              : null,
          },
        ],
      });
    }
    if (path === settingsPath && !init?.method) {
      return Response.json({
        monthlyExpenses: configured ? "500.00" : null,
        targetMonths: configured ? 6 : null,
      });
    }
    if (path === settingsPath && init?.method === "PUT") {
      expect(JSON.parse(String(init.body))).toEqual({
        monthlyExpenses: 500,
        targetMonths: 6,
      });
      configured = true;
      return Response.json({ message: "Configuração atualizada." });
    }
    if (path === balancePath && init?.method === "PUT") {
      expect(JSON.parse(String(init.body))).toEqual(savedBalance);
      observed = true;
      return Response.json({ message: "Saldo atualizado." }, { status: 201 });
    }
    throw new Error(`Unexpected request: ${init?.method ?? "GET"} ${path}`);
  });
  vi.stubGlobal("fetch", fetchMock);

  const user = userEvent.setup();
  const onNavigationChange = vi.fn();
  const { unmount } = render(
    <PortfolioObjectives
      navigation={{
        open: true,
        objectiveId: null,
        screen: null,
      }}
      onNavigationChange={onNavigationChange}
    />,
    { wrapper: QueryClientWrapper },
  );
  await user.click(
    await screen.findByRole("button", {
      name: "Abrir objetivo Reserva de emergência",
    }),
  );
  expect(onNavigationChange).toHaveBeenLastCalledWith("reserve", null);
  await user.click(screen.getByRole("button", { name: "Opções avançadas" }));
  await user.click(
    screen.getByRole("button", { name: "Editar despesas e meta" }),
  );
  expect(onNavigationChange).toHaveBeenLastCalledWith(
    "reserve",
    "reserve-settings",
  );

  await user.type(
    await screen.findByLabelText("Despesas mensais (R$)"),
    "50000",
  );
  await user.type(screen.getByLabelText("Meta (meses)"), "6");
  await user.click(screen.getByRole("button", { name: "Salvar configuração" }));
  await screen.findByRole("button", { name: "Salvar configuração" });
  await user.click(screen.getByRole("button", { name: "Voltar" }));
  expect(onNavigationChange).toHaveBeenLastCalledWith("reserve", null);
  expect(await screen.findByText("Atualizar saldo da Reserva")).toBeTruthy();
  expect(await screen.findByText("R$ 3.000,00")).toBeTruthy();

  const amount = screen.getByLabelText(
    "Saldo observado de Reserva de emergência",
  );
  const date = screen.getByLabelText("Data-base");
  await user.type(amount, "100000");
  await user.clear(date);
  await user.type(date, "15112026");
  await user.click(screen.getByRole("button", { name: "Salvar saldo" }));
  expect(await screen.findByText("R$ 1.000,00")).toBeTruthy();
  expect(
    screen.getByRole("progressbar", {
      name: "Progresso de Reserva de emergência: 33%",
    }),
  ).toBeTruthy();

  unmount();
  render(
    <PortfolioObjectives
      navigation={{ open: true, objectiveId: "reserve", screen: null }}
    />,
    { wrapper: QueryClientWrapper },
  );
  expect(await screen.findByText("R$ 1.000,00")).toBeTruthy();
  expect(screen.getByText("Informado em 15/11/2026")).toBeTruthy();
  expect(
    fetchMock.mock.calls
      .filter(([, init]) => init?.method === "PUT")
      .map(([path]) => path),
  ).toEqual([settingsPath, balancePath]);
});

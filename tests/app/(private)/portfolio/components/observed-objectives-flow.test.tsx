// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { PortfolioObjectives } from "@/app/(private)/portfolio/_components/portfolio-objectives";
import { QueryClientWrapper } from "../../../../utils/query-client-wrapper";

afterEach(() => vi.unstubAllGlobals());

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

// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it } from "vitest";
import { FinancialMonthlyClose } from "@/app/(private)/financas/_components/financial-monthly-close";

const closed = {
  realizedIncome: "800.00",
  realizedExpenses: "625.00",
  recordedBalance: "175.00",
  expectedIncome: "900.00",
  expectedExpenses: "600.00",
  expectedBalance: "300.00",
};
const category = (id: string, amount: string) => ({
  categoryId: id,
  categoryName: id,
  amount,
});
afterEach(cleanup);

it("shows the three largest comparable changes and separates recorded and planned amounts", async () => {
  render(
    <FinancialMonthlyClose
      month="2026-12"
      monthInProgress
      summary={closed}
      expenses={[
        category("Transporte", "150"),
        category("Lazer", "110"),
        category("Mercado", "20"),
        category("Casa", "150"),
        category("Zero", "100"),
        category("Sem anterior", "500"),
        category("Inválida", "x"),
      ]}
      previous={{
        month: "2026-11",
        expenses: [
          category("Transporte", "100"),
          category("Lazer", "100"),
          category("Mercado", "100"),
          category("Casa", "100"),
          category("Zero", "100"),
        ],
      }}
    />,
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Detalhes da conferência" }),
  );
  expect(screen.getByText(/Resumo parcial/)).toBeTruthy();
  expect(screen.getByText("Realizado")).toBeTruthy();
  expect(screen.getByText("Previsão registrada")).toBeTruthy();
  expect(screen.getByText(/175,00/)).toBeTruthy();
  expect(screen.getByText(/300,00/)).toBeTruthy();
  expect(screen.getByText(/Comparação com novembro de 2026/)).toBeTruthy();
  const lines = screen.getAllByRole("listitem", { hidden: true });
  expect(lines).toHaveLength(3);
  expect(lines[0].textContent).toMatch(/Mercado.*80,00 a menos/);
  expect(lines[1].textContent).toMatch(/Casa.*50,00 a mais/);
  expect(lines[2].textContent).toMatch(/Transporte.*50,00 a mais/);
});

it.each([
  { ...closed, realizedIncome: null, recordedBalance: null },
  { ...closed, realizedExpenses: null, recordedBalance: null },
])("shows missing data without treating it as zero", async (summary) => {
  render(
    <FinancialMonthlyClose
      month="2026-08"
      monthInProgress={false}
      summary={summary}
      expenses={[]}
    />,
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Detalhes da conferência" }),
  );
  expect(screen.getByText(/Resumo dos registros/)).toBeTruthy();
  expect(screen.getAllByText("Sem registro")).toHaveLength(2);
  expect(screen.getByText(/Nenhuma diferença identificada/)).toBeTruthy();
});

it("shows the realized summary first and expands only the details by keyboard", async () => {
  const user = userEvent.setup();
  render(
    <FinancialMonthlyClose
      month="2026-12"
      monthInProgress
      summary={closed}
      expenses={[]}
    />,
  );
  const trigger = screen.getByRole("button", {
    name: "Detalhes da conferência",
  });
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  expect(
    screen.getByRole("heading", { name: "Fechamento do mês" }),
  ).toBeTruthy();
  expect(screen.getByText(/dezembro de 2026.*Resumo parcial/)).toBeTruthy();
  const visibleAmounts = within(
    screen.getByRole("region", { name: "Realizado" }),
  );
  for (const amount of [/175,00/, /800,00/, /625,00/]) {
    expect(visibleAmounts.getByText(amount)).toBeTruthy();
  }
  expect(screen.queryByText("Previsão registrada")).toBeNull();
  expect(
    screen.queryByRole("region", { name: "Conferência do mês" }),
  ).toBeNull();
  await user.tab();
  expect(document.activeElement).toBe(trigger);
  await user.keyboard("{Enter}");
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByText("Previsão registrada")).toBeTruthy();
  expect(
    screen.getByRole("region", { name: "Conferência do mês" }),
  ).toBeTruthy();
  await user.keyboard(" ");
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  expect(visibleAmounts.getByText(/175,00/)).toBeTruthy();
  expect(screen.queryByText("Previsão registrada")).toBeNull();
  expect(screen.queryByText(/como foi calculado/i)).toBeNull();
});

it("shows the latest recorded date without claiming statement coverage, plus the review shortcut", async () => {
  render(
    <FinancialMonthlyClose
      month="2026-12"
      monthInProgress
      summary={closed}
      expenses={[]}
      lastRegisteredOn="2026-12-04"
      hasReviewItems
    />,
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Detalhes da conferência" }),
  );
  expect(screen.getByText("04/12/2026").getAttribute("datetime")).toBe(
    "2026-12-04",
  );
  expect(screen.getByText("Período do extrato não confirmado.")).toBeTruthy();
  expect(
    screen
      .getByRole("link", { name: "Ver pendências de conferência" })
      .getAttribute("href"),
  ).toBe("#pendencias-de-conferencia");
  expect(screen.queryByText("Mês completo")).toBeNull();
});

it("shows file-declared periods without treating them as reconciled", async () => {
  render(
    <FinancialMonthlyClose
      month="2026-12"
      monthInProgress
      summary={closed}
      expenses={[]}
      lastRegisteredOn="2026-12-15"
      declaredStatementPeriods={[{ start: "2026-12-01", end: "2026-12-31" }]}
    />,
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Detalhes da conferência" }),
  );
  expect(screen.getByText("15/12/2026")).toBeTruthy();
  expect(screen.getByText("01/12/2026")).toBeTruthy();
  expect(screen.getByText("31/12/2026")).toBeTruthy();
  expect(screen.getByText(/Informado no extrato, não conferido/)).toBeTruthy();
  expect(screen.queryByText(/extrato não confirmado/)).toBeNull();
});

it("keeps a registered zero distinct from an absent amount before opening details", () => {
  render(
    <FinancialMonthlyClose
      month="2026-12"
      monthInProgress
      summary={{
        ...closed,
        realizedIncome: "0.00",
        realizedExpenses: null,
        recordedBalance: null,
      }}
      expenses={[]}
    />,
  );
  const summary = within(screen.getByRole("region", { name: "Realizado" }));
  expect(summary.getByText(/0,00/)).toBeTruthy();
  expect(summary.getAllByText("Sem registro")).toHaveLength(2);
  expect(screen.queryByText(/300,00/)).toBeNull();
});

it("keeps update and realized figures visible but groups all proof actions in one closed control", async () => {
  const user = userEvent.setup();
  render(
    <FinancialMonthlyClose
      month="2026-11"
      monthInProgress={false}
      summary={closed}
      expenses={[]}
      updateAction={<button>Atualizar este mês</button>}
      reviewActions={
        <>
          <button>Conferir saldo do extrato</button>
          <button>Ver contas e cartões do mês</button>
          <button>Revisar despesas essenciais pagas</button>
        </>
      }
    />,
  );
  const disclosure = screen.getByRole("button", {
    name: "Detalhes da conferência",
  });
  const detailButtons = [
    "Conferir saldo do extrato",
    "Ver contas e cartões do mês",
    "Revisar despesas essenciais pagas",
  ];
  expect(disclosure.getAttribute("aria-expanded")).toBe("false");
  expect(
    screen.getByRole("button", { name: "Atualizar este mês" }),
  ).toBeTruthy();
  expect(
    within(screen.getByRole("region", { name: "Realizado" })).getByText(
      /175,00/,
    ),
  ).toBeTruthy();
  detailButtons.forEach((name) =>
    expect(screen.queryByRole("button", { name })).toBeNull(),
  );
  await user.click(disclosure);
  detailButtons.forEach((name) =>
    expect(screen.getByRole("button", { name })).toBeTruthy(),
  );
  expect(screen.getByText("Previsão registrada")).toBeTruthy();
  await user.click(disclosure);
  detailButtons.forEach((name) =>
    expect(screen.queryByRole("button", { name })).toBeNull(),
  );
  expect(
    screen.getByRole("button", { name: "Atualizar este mês" }),
  ).toBeTruthy();
});

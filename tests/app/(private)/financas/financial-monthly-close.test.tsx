// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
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

it("shows the three largest comparable changes and separates recorded and planned amounts", () => {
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
  expect(screen.getByText(/não o saldo disponível/)).toBeTruthy();
});

it.each([
  { ...closed, realizedIncome: null, recordedBalance: null },
  { ...closed, realizedExpenses: null, recordedBalance: null },
])("shows missing data without treating it as zero", (summary) => {
  render(
    <FinancialMonthlyClose
      month="2026-08"
      monthInProgress={false}
      summary={summary}
      expenses={[]}
    />,
  );
  expect(screen.getByText(/Resumo dos registros/)).toBeTruthy();
  expect(screen.getAllByText("Sem registro")).toHaveLength(2);
  expect(screen.getByText(/ausência de dados como zero/)).toBeTruthy();
  expect(screen.getByText(/Nenhuma diferença identificada/)).toBeTruthy();
});

it("leaves the recorded total visible and keeps the calculation details on demand", async () => {
  const user = userEvent.setup();
  render(
    <FinancialMonthlyClose
      month="2026-12"
      monthInProgress
      summary={closed}
      expenses={[]}
    />,
  );
  const close = screen.getByText("Fechamento do mês", { exact: true });
  await user.click(close);
  const total = screen.getByText(/175,00/);
  const explain = screen.getByLabelText(
    "Como foi calculado? Diferença realizada",
  );
  const details = explain.closest("details")!;
  expect(details.open).toBe(false);
  expect(details.contains(total)).toBe(false);
  await user.click(explain);
  expect(details.open).toBe(true);
  expect(details.textContent).toContain("800,00");
  expect(details.textContent).toContain("625,00");
  expect(details.textContent).toContain("dezembro de 2026");
  expect(details.textContent).toContain("Transferências identificadas");
  expect(details.textContent).toContain("não o saldo disponível");
  await user.click(explain);
  expect(details.open).toBe(false);
});

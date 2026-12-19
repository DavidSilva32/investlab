// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it } from "vitest";
import { FinancialDemoTour } from "@/app/(public)/demonstracao/_components/financial-demo-tour";

afterEach(cleanup);

it("takes focus to the next action with keyboard or touch and keeps initial state", async () => {
  render(<FinancialDemoTour />);
  const user = userEvent.setup();
  await user.click(
    screen.getByRole("button", { name: /Adicionar compra de mercado/ }),
  );
  const next = screen.getByRole("button", { name: /Ver a reserva/ });
  next.focus();
  await user.keyboard("{Enter}");
  const assistant = screen.getByRole("button", {
    name: /Experimentar o assistente/,
  });
  expect(document.activeElement).toBe(assistant);
  await user.pointer([
    { keys: "[TouchA>]", target: assistant },
    { keys: "[/TouchA]", target: assistant },
  ]);
  expect(document.activeElement).toBe(
    screen.getByRole("button", { name: /Onde está a maior parte/ }),
  );
  await user.keyboard("{Enter}");
  expect(screen.getByText(/renda fixa: 40%/)).toBeTruthy();
  const lastTab = screen.getByRole("tab", { name: /Assistente/ });
  lastTab.focus();
  await user.keyboard("{ArrowLeft}");
  const reserveTab = screen.getByRole("tab", { name: /Reserva/ });
  expect(document.activeElement).toBe(reserveTab);
  await user.keyboard("{ArrowLeft}");
  expect(screen.getByRole("button", { name: /Desfazer compra/ })).toBeTruthy();
});

it("shows the impact of a custom expense and can recategorize or remove it", async () => {
  render(<FinancialDemoTour />);
  const user = userEvent.setup();
  const name = screen.getByLabelText("Nome do gasto");
  const value = screen.getByLabelText("Valor (R$)");
  await user.click(screen.getByRole("button", { name: "Adicionar gasto" }));
  expect(screen.getByRole("alert").textContent).toContain("Informe um nome");

  await user.type(name, "Farmácia");
  await user.type(value, "0");
  await user.click(screen.getByRole("button", { name: "Adicionar gasto" }));
  expect(screen.getByRole("alert").textContent).toContain("maior que zero");

  await user.clear(value);
  await user.type(value, "74,90");
  await user.click(screen.getByRole("button", { name: "Adicionar gasto" }));
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByText("Farmácia")).toBeTruthy();
  expect(screen.getByText("R$ 1.324,90")).toBeTruthy();
  expect(screen.getByRole("status").textContent).toContain("R$ 725,10");

  await user.click(screen.getByRole("combobox", { name: "Categoria" }));
  await user.click(await screen.findByRole("option", { name: "Transporte" }));
  await user.clear(value);
  await user.type(value, "250.25");
  await user.click(screen.getByRole("button", { name: "Atualizar gasto" }));
  expect(screen.getByText("R$ 900,25")).toBeTruthy();
  expect(screen.getByText("R$ 1.250")).toBeTruthy();
  expect(screen.getByRole("status").textContent).toContain("R$ 549,75");

  await user.clear(value);
  await user.type(value, "1000");
  await user.click(screen.getByRole("button", { name: "Atualizar gasto" }));
  expect(screen.getByRole("status").textContent).toContain(
    "Faltam no mês: R$ 200",
  );
  expect(screen.getByText("-R$ 200")).toBeTruthy();

  await user.click(screen.getByRole("button", { name: "Remover gasto" }));
  expect(screen.queryByText("Farmácia")).toBeNull();
  expect(screen.getByRole("status").textContent).toContain("R$ 800");
});

// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { WithdrawalScenarioCalculator } from "@/app/(private)/planning/_components/withdrawal-scenario";

function start() {
  render(<WithdrawalScenarioCalculator />);
  expect(screen.queryByText("Patrimônio necessário no cenário")).toBeNull();
  fireEvent.click(
    screen.getByRole("button", { name: "Simular independência financeira" }),
  );
}

function submit() {
  fireEvent.submit(
    screen.getByRole("button", { name: "Calcular cenário" }).closest("form")!,
  );
}

describe("withdrawal scenario calculator", () => {
  afterEach(cleanup);

  it("lets the person explicitly choose a hypothetical rate without using their portfolio", () => {
    start();
    fireEvent.change(screen.getByLabelText("Quanto você precisa por mês?"), {
      target: { value: "3.000" },
    });
    const input = screen.getByLabelText<HTMLInputElement>(
      "Retirada por ano (%)",
    );
    expect(input.value).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "4%" }));
    submit();
    const result = screen.getByRole("status");
    expect(within(result).getByText(/R\$\s*900\.000,00/)).toBeTruthy();
    expect(
      within(result).getByText(/não garante que o dinheiro dure/),
    ).toBeTruthy();
    expect(within(result).queryByText("Quanto tempo o saldo cobre")).toBeNull();
    fireEvent.change(input, { target: { value: "3,5" } });
    expect(screen.queryByRole("status")).toBeNull();
    submit();
    expect(
      within(screen.getByRole("status")).getByText(/R\$\s*1\.028\.571,43/),
    ).toBeTruthy();
  });

  it("preserves all premises across the outer collapse and clears stale results when the expense changes", () => {
    start();
    const outer = screen.getByRole("button", {
      name: "Simular independência financeira",
    });
    fireEvent.change(screen.getByLabelText("Quanto você precisa por mês?"), {
      target: { value: "3.000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "4%" }));
    fireEvent.click(
      screen.getByRole("button", {
        name: "Calcular por quanto tempo meu saldo dura",
      }),
    );
    fireEvent.change(screen.getByLabelText("Outra renda mensal líquida"), {
      target: { value: "1000" },
    });
    fireEvent.change(screen.getByLabelText("Saldo separado para gastar"), {
      target: { value: "9000" },
    });
    submit();
    fireEvent.click(outer);
    fireEvent.click(outer);
    for (const [label, value] of [
      ["Quanto você precisa por mês?", "3.000"],
      ["Retirada por ano (%)", "4"],
      ["Outra renda mensal líquida", "1000"],
      ["Saldo separado para gastar", "9000"],
    ])
      expect(screen.getByLabelText(label)).toHaveProperty("value", value);
    expect(screen.getByText(/4 meses completos/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Quanto você precisa por mês?"), {
      target: { value: "2.000" },
    });
    expect(screen.queryByText("Patrimônio necessário no cenário")).toBeNull();
    submit();
    expect(screen.getByText(/R\$\s*600\.000,00/)).toBeTruthy();
  });

  it("shows missing cost and rate without presenting a zero result", () => {
    start();
    submit();
    expect(screen.getByRole("alert").textContent).toMatch(/gasto mensal/);
    fireEvent.change(screen.getByLabelText("Quanto você precisa por mês?"), {
      target: { value: "1000" },
    });
    submit();
    expect(screen.getByRole("alert").textContent).toMatch(/taxa maior/);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("preserves the coverage draft and keeps the independent target visible when hidden", () => {
    start();
    fireEvent.change(screen.getByLabelText("Quanto você precisa por mês?"), {
      target: { value: "3.000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "3%" }));
    const toggle = screen.getByRole("button", {
      name: "Calcular por quanto tempo meu saldo dura",
    });
    fireEvent.click(toggle);
    submit();
    expect(
      within(screen.getByRole("status")).getByText(
        /Informe a outra renda mensal/,
      ),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Outra renda mensal líquida"), {
      target: { value: "1500" },
    });
    fireEvent.change(screen.getByLabelText("Saldo separado para gastar"), {
      target: { value: "9800" },
    });
    submit();
    expect(
      within(screen.getByRole("status")).getByText(/6 meses completos/),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Outra renda mensal líquida"), {
      target: { value: "3000" },
    });
    submit();
    expect(
      within(screen.getByRole("status")).getByText(
        /A renda informada cobre o gasto mensal/,
      ),
    ).toBeTruthy();
    fireEvent.click(toggle);
    expect(screen.getByText("Patrimônio necessário no cenário")).toBeTruthy();
    expect(screen.queryByText("Quanto tempo o saldo cobre")).toBeNull();
    fireEvent.click(toggle);
    expect(screen.getByLabelText("Outra renda mensal líquida")).toHaveProperty(
      "value",
      "3000",
    );
    expect(screen.getByLabelText("Saldo separado para gastar")).toHaveProperty(
      "value",
      "9800",
    );
    submit();
    expect(
      screen.getByText(/A renda informada cobre o gasto mensal/),
    ).toBeTruthy();
    fireEvent.click(toggle);
    submit();
    expect(
      within(screen.getByRole("status")).queryByText(
        "Quanto tempo o saldo cobre",
      ),
    ).toBeNull();
  });
});

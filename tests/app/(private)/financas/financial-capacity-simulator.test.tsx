// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ request: vi.fn() }));
const toast = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ apiRequest: api.request }));
vi.mock("sonner", () => ({ toast }));

const currentMonth = (() => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  return `${year}-${month}`;
})();

import { FinancialCapacitySimulator } from "@/app/(private)/financas/_components/financial-capacity-simulator";

const baseline = (
  month = "2099-01",
  income: string | null = "800000",
  expenses: string | null = "600000",
) => ({
  month,
  realizedIncomeCents: null,
  realizedExpenseCents: null,
  baselineIncomeCents: income,
  baselineExpenseCents: expenses,
  baseBalanceCents:
    income === null || expenses === null
      ? null
      : (BigInt(income) - BigInt(expenses)).toString(),
  incomeCents: null,
  expenseCents: null,
  simulatedBalanceCents: null,
  status: "unavailable",
  completeness: "recorded_only",
  canSimulateStrategy: false,
});

const simulation = (
  month = "2099-01",
  income = "787475",
  expenses = "630010",
) => ({
  ...baseline(month),
  incomeCents: income,
  expenseCents: expenses,
  simulatedBalanceCents: (BigInt(income) - BigInt(expenses)).toString(),
  status:
    BigInt(income) - BigInt(expenses) > 0n
      ? "positive"
      : BigInt(income) - BigInt(expenses) < 0n
        ? "negative"
        : "zero",
  canSimulateStrategy: BigInt(income) > BigInt(expenses),
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("FinancialCapacitySimulator", () => {
  it("starts collapsed and loads known monthly totals when opened", async () => {
    const user = userEvent.setup();
    api.request.mockResolvedValueOnce(baseline());
    render(<FinancialCapacitySimulator month="2099-01" />);

    expect(screen.queryByLabelText("Renda do mês")).toBeNull();
    await user.click(
      screen.getByRole("button", { name: "Simular mudança no mês" }),
    );

    expect(screen.getByLabelText("Renda do mês")).toBeTruthy();
    expect(screen.getByLabelText("Despesas do mês")).toBeTruthy();
    expect(
      screen.getByLabelText("Renda do mês").getAttribute("value"),
    ).toContain("8.000,00");
    expect(
      screen.getByLabelText("Despesas do mês").getAttribute("value"),
    ).toContain("6.000,00");
    expect(screen.getByText(/não altera seus registros/)).toBeTruthy();
    await waitFor(() =>
      expect(api.request).toHaveBeenCalledWith(
        "/api/finance-capacity",
        { method: "POST", body: JSON.stringify({ month: "2099-01" }) },
        "Não foi possível carregar os valores do mês.",
      ),
    );
  });

  it.each([
    ["55000", "105000", "650000", "150000"],
    ["100000", "50000", "550000", "250000"],
    ["55000", "355000", "900000", "-100000"],
  ])(
    "replaces rent %s with %s without saving financial entries",
    async (current, replacement, expenses, balance) => {
      const user = userEvent.setup();
      api.request
        .mockResolvedValueOnce(baseline())
        .mockResolvedValueOnce(simulation("2099-01", "800000", expenses));
      render(<FinancialCapacitySimulator month="2099-01" />);
      await user.click(
        screen.getByRole("button", { name: "Simular mudança no mês" }),
      );
      await user.click(
        screen.getByRole("checkbox", { name: "Simular troca de aluguel" }),
      );
      const button = screen.getByRole("button", { name: "Simular" });
      expect(button.hasAttribute("disabled")).toBe(true);
      fireEvent.change(screen.getByLabelText("Aluguel atual"), {
        target: { value: current },
      });
      expect(button.hasAttribute("disabled")).toBe(true);
      fireEvent.change(screen.getByLabelText("Aluguel novo"), {
        target: { value: replacement },
      });
      expect(screen.getByText(/Diferença nas despesas por mês/)).toBeTruthy();
      await user.click(button);
      await screen.findByText("Saldo com esses valores");
      expect(api.request).toHaveBeenLastCalledWith(
        "/api/finance-capacity",
        {
          method: "POST",
          body: JSON.stringify({
            month: "2099-01",
            incomeCents: "800000",
            expenseCents: expenses,
          }),
        },
        "Não foi possível simular a capacidade mensal.",
      );
      expect(api.request).toHaveBeenCalledTimes(2);
      if (balance.startsWith("-")) {
        expect(
          screen.getByText(/as despesas superam a renda informada/),
        ).toBeTruthy();
        expect(
          screen.queryByRole("link", {
            name: "Levar este valor para simular na Estratégia",
          }),
        ).toBeNull();
      }
      await user.click(
        screen.getByRole("checkbox", { name: "Simular troca de aluguel" }),
      );
      expect(screen.queryByLabelText("Aluguel novo")).toBeNull();
      expect(
        screen.getByLabelText("Despesas do mês").getAttribute("value"),
      ).toContain("6.000,00");
      expect(screen.queryByText("Saldo com esses valores")).toBeNull();
    },
  );

  it("blocks rent that does not fit the expense baseline and unsupported totals", async () => {
    const user = userEvent.setup();
    api.request.mockResolvedValueOnce(baseline());
    render(<FinancialCapacitySimulator month="2099-01" />);
    await user.click(
      screen.getByRole("button", { name: "Simular mudança no mês" }),
    );
    await user.click(
      screen.getByRole("checkbox", { name: "Simular troca de aluguel" }),
    );
    const current = screen.getByLabelText("Aluguel atual");
    const replacement = screen.getByLabelText("Aluguel novo");
    const submit = screen.getByRole("button", { name: "Simular" });
    fireEvent.change(current, { target: { value: "600001" } });
    fireEvent.change(replacement, { target: { value: "55000" } });
    expect(screen.getByText(/O aluguel atual não pode/)).toBeTruthy();
    expect(submit.hasAttribute("disabled")).toBe(true);
    fireEvent.change(current, { target: { value: "55000" } });
    fireEvent.change(replacement, { target: { value: "100000000000000" } });
    expect(screen.getByText(/Use valores e um total/)).toBeTruthy();
    expect(submit.hasAttribute("disabled")).toBe(true);
    fireEvent.change(replacement, { target: { value: "99999999999999" } });
    expect(screen.getByText(/Use valores e um total/)).toBeTruthy();
    expect(submit.hasAttribute("disabled")).toBe(true);
    expect(api.request).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["100000", "700000", "R$ 7.000,00"],
    ["800000", "0", "R$ 0,00"],
  ])(
    "removes only the specified income source (%s)",
    async (lost, remaining, expectedIncome) => {
      const user = userEvent.setup();
      api.request
        .mockResolvedValueOnce(baseline())
        .mockResolvedValueOnce(simulation("2099-01", remaining, "600000"));
      render(<FinancialCapacitySimulator month="2099-01" />);
      await user.click(
        screen.getByRole("button", { name: "Simular mudança no mês" }),
      );
      const loss = screen.getByRole("checkbox", {
        name: "Simular perda de renda",
      });
      await user.click(loss);
      const button = screen.getByRole("button", { name: "Simular" });
      expect(button.hasAttribute("disabled")).toBe(true);
      fireEvent.change(screen.getByLabelText("Renda que deixaria de entrar"), {
        target: { value: lost },
      });
      expect(
        screen.getByText(/Renda restante:/).textContent?.replace(/\s+/g, " "),
      ).toContain(expectedIncome);
      await user.click(button);
      await screen.findByText("Saldo com esses valores");
      expect(api.request).toHaveBeenLastCalledWith(
        "/api/finance-capacity",
        {
          method: "POST",
          body: JSON.stringify({
            month: "2099-01",
            incomeCents: remaining,
            expenseCents: "600000",
          }),
        },
        "Não foi possível simular a capacidade mensal.",
      );
      expect(
        screen.queryByRole("link", {
          name: "Levar este valor para simular na Estratégia",
        }),
      ).toBeNull();
      if (remaining === "0")
        expect(
          screen.getByText(/as despesas superam a renda informada/),
        ).toBeTruthy();

      const rent = screen.getByRole("checkbox", {
        name: "Simular troca de aluguel",
      });
      await user.click(rent);
      expect(
        screen.queryByLabelText("Renda que deixaria de entrar"),
      ).toBeNull();
      expect(screen.queryByText("Saldo com esses valores")).toBeNull();
      expect(
        screen.getByLabelText("Renda do mês").getAttribute("value"),
      ).toContain("8.000,00");
      await user.click(loss);
      expect(screen.queryByLabelText("Aluguel novo")).toBeNull();
      await user.click(loss);
      expect(
        screen.queryByLabelText("Renda que deixaria de entrar"),
      ).toBeNull();
      expect(
        screen.getByLabelText("Renda do mês").getAttribute("value"),
      ).toContain("8.000,00");
    },
  );

  it("does not infer missing income and rejects a loss larger than the monthly income", async () => {
    const user = userEvent.setup();
    api.request.mockResolvedValueOnce(baseline("2099-01", null));
    render(<FinancialCapacitySimulator month="2099-01" />);
    await user.click(
      screen.getByRole("button", { name: "Simular mudança no mês" }),
    );
    await user.click(
      screen.getByRole("checkbox", { name: "Simular perda de renda" }),
    );
    const input = screen.getByLabelText("Renda que deixaria de entrar");
    const button = screen.getByRole("button", { name: "Simular" });
    fireEvent.change(input, { target: { value: "100001" } });
    expect(button.hasAttribute("disabled")).toBe(true);
    fireEvent.change(screen.getByLabelText("Renda do mês"), {
      target: { value: "100000" },
    });
    expect(screen.getByText(/valor retirado não pode/)).toBeTruthy();
    expect(button.hasAttribute("disabled")).toBe(true);
    fireEvent.change(input, { target: { value: "100000000000000" } });
    expect(screen.getByText(/Informe uma perda de até/)).toBeTruthy();
    expect(button.hasAttribute("disabled")).toBe(true);
    expect(api.request).toHaveBeenCalledTimes(1);
  });

  it("uses the current-month baseline explanation after a successful simulation", async () => {
    const user = userEvent.setup();
    api.request
      .mockResolvedValueOnce(baseline(currentMonth))
      .mockResolvedValueOnce(simulation(currentMonth));
    render(<FinancialCapacitySimulator month={currentMonth} />);
    await user.click(
      screen.getByRole("button", { name: "Simular mudança no mês" }),
    );
    await screen.findByLabelText("Renda do mês");
    await user.click(screen.getByRole("button", { name: "Simular" }));

    expect(
      await screen.findByText("Previsões + realizados sem previsão"),
    ).toBeTruthy();
  });

  it("submits masked absolute monthly totals and exposes a positive Strategy prefill", async () => {
    const user = userEvent.setup();
    api.request
      .mockResolvedValueOnce(baseline())
      .mockResolvedValueOnce(simulation());
    render(<FinancialCapacitySimulator month="2099-01" />);
    await user.click(
      screen.getByRole("button", { name: "Simular mudança no mês" }),
    );
    const income = await screen.findByLabelText("Renda do mês");
    const expenses = screen.getByLabelText("Despesas do mês");
    await user.clear(income);
    await user.type(income, "787475");
    await user.clear(expenses);
    await user.type(expenses, "630010");
    await user.click(screen.getByRole("button", { name: "Simular" }));

    await waitFor(() =>
      expect(api.request).toHaveBeenLastCalledWith(
        "/api/finance-capacity",
        {
          method: "POST",
          body: JSON.stringify({
            month: "2099-01",
            incomeCents: "787475",
            expenseCents: "630010",
          }),
        },
        "Não foi possível simular a capacidade mensal.",
      ),
    );
    expect(
      await screen.findByText((content) => content.includes("1.574,65")),
    ).toBeTruthy();
    expect(
      screen
        .getByRole("link", {
          name: "Levar este valor para simular na Estratégia",
        })
        .getAttribute("href"),
    ).toBe("/estrategia?aporteCents=157465");
  });

  it("refreshes the monthly baseline and clears a previous result on re-open", async () => {
    const user = userEvent.setup();
    api.request
      .mockResolvedValueOnce(baseline("2099-01", "11100", "1000"))
      .mockResolvedValueOnce(simulation("2099-01", "30000", "10000"))
      .mockResolvedValueOnce(baseline("2099-01", "22200", "3000"));
    render(<FinancialCapacitySimulator month="2099-01" />);
    const trigger = screen.getByRole("button", {
      name: "Simular mudança no mês",
    });
    await user.click(trigger);
    const income = await screen.findByLabelText("Renda do mês");
    expect(income).toHaveProperty("value", "R$ 111,00");

    await user.clear(income);
    await user.type(income, "30000");
    await user.clear(screen.getByLabelText("Despesas do mês"));
    await user.type(screen.getByLabelText("Despesas do mês"), "10000");
    await user.click(screen.getByRole("button", { name: "Simular" }));
    expect(
      await screen.findByRole("link", { name: /Estratégia/ }),
    ).toBeTruthy();

    await user.click(trigger);
    await user.click(trigger);

    await waitFor(() => expect(api.request).toHaveBeenCalledTimes(3));
    expect(await screen.findByLabelText("Renda do mês")).toHaveProperty(
      "value",
      "R$ 222,00",
    );
    expect(screen.getByLabelText("Despesas do mês")).toHaveProperty(
      "value",
      "R$ 30,00",
    );
    expect(screen.queryByRole("link", { name: /Estratégia/ })).toBeNull();
  });

  it("leaves unknown baseline fields blank and disables simulation until entered", async () => {
    const user = userEvent.setup();
    api.request.mockResolvedValueOnce(baseline("2099-01", null, null));
    render(<FinancialCapacitySimulator month="2099-01" />);
    await user.click(
      screen.getByRole("button", { name: "Simular mudança no mês" }),
    );

    expect(await screen.findByLabelText("Renda do mês")).toHaveProperty(
      "value",
      "",
    );
    expect(screen.getByLabelText("Despesas do mês")).toHaveProperty(
      "value",
      "",
    );
    expect(
      screen.getByRole("button", { name: "Simular" }).hasAttribute("disabled"),
    ).toBe(true);
    expect(screen.queryByRole("link", { name: /Estratégia/ })).toBeNull();
  });

  it("preserves pasted digits beyond the limit and blocks the simulation", async () => {
    const user = userEvent.setup();
    api.request.mockResolvedValueOnce(baseline());
    render(<FinancialCapacitySimulator month="2099-01" />);
    await user.click(
      screen.getByRole("button", { name: "Simular mudança no mês" }),
    );
    const income = await screen.findByLabelText("Renda do mês");

    fireEvent.change(income, { target: { value: "123456789012345" } });

    expect(income).toHaveProperty("value", "R$ 1.234.567.890.123,45");
    expect(screen.getByRole("alert").textContent).toContain(
      "Informe até R$ 999.999.999.999,99.",
    );
    expect(
      screen.getByRole("button", { name: "Simular" }).hasAttribute("disabled"),
    ).toBe(true);
    expect(api.request).toHaveBeenCalledTimes(1);
  });

  it("preserves the digit-based caret during a middle edit", async () => {
    const user = userEvent.setup();
    api.request.mockResolvedValueOnce(baseline());
    render(<FinancialCapacitySimulator month="2099-01" />);
    await user.click(
      screen.getByRole("button", { name: "Simular mudança no mês" }),
    );
    const income = (await screen.findByLabelText(
      "Renda do mês",
    )) as HTMLInputElement;

    income.focus();
    income.setSelectionRange(5, 5, "forward");
    await user.keyboard("{Backspace}");

    expect(income.value).toBe("R$ 8.000,00");
    expect(income.selectionStart).toBe(4);
  });

  it("does not offer a Strategy link for a negative simulated balance", async () => {
    const user = userEvent.setup();
    api.request
      .mockResolvedValueOnce(baseline())
      .mockResolvedValueOnce(simulation("2099-01", "5000", "7000"));
    render(<FinancialCapacitySimulator month="2099-01" />);
    await user.click(
      screen.getByRole("button", { name: "Simular mudança no mês" }),
    );
    await screen.findByLabelText("Renda do mês");
    await user.clear(screen.getByLabelText("Renda do mês"));
    await user.type(screen.getByLabelText("Renda do mês"), "5000");
    await user.clear(screen.getByLabelText("Despesas do mês"));
    await user.type(screen.getByLabelText("Despesas do mês"), "7000");
    await user.click(screen.getByRole("button", { name: "Simular" }));

    expect(
      await screen.findByText(/despesas superam a renda informada/),
    ).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Estratégia/ })).toBeNull();
  });

  it.each([
    ["2099-01", "900000", "1.000,00", "3.000,00", "Somente valores previstos"],
    [
      currentMonth,
      "500000",
      "-R$ 3.000,00",
      "-R$ 1.000,00",
      "Previsões + realizados sem previsão",
    ],
    [
      currentMonth,
      "0",
      "-R$ 8.000,00",
      "-R$ 6.000,00",
      "Previsões + realizados sem previsão",
    ],
  ])(
    "compares the explicit new income in %s: %s",
    async (month, newIncome, delta, balance, source) => {
      const user = userEvent.setup();
      api.request
        .mockResolvedValueOnce(baseline(month))
        .mockResolvedValueOnce(simulation(month, newIncome, "600000"));
      render(<FinancialCapacitySimulator month={month} />);
      await user.click(
        screen.getByRole("button", { name: "Simular mudança no mês" }),
      );
      await user.click(
        screen.getByRole("checkbox", { name: "Simular nova renda" }),
      );
      const run = screen.getByRole("button", { name: "Simular" });
      expect(run.hasAttribute("disabled")).toBe(true);
      fireEvent.change(screen.getByLabelText("Nova renda mensal"), {
        target: { value: newIncome },
      });
      expect(
        screen.getByText(/Diferença em relação à renda informada/).textContent,
      ).toContain(delta);
      expect(
        (screen.getByLabelText("Renda do mês") as HTMLInputElement).value,
      ).toContain("8.000,00");
      await user.click(run);
      expect(await screen.findByText(source)).toBeTruthy();
      expect(
        screen.getByText("Saldo com esses valores").parentElement?.textContent,
      ).toContain(balance);
      expect(screen.queryByRole("link", { name: /Estratégia/ })).toBeNull();
      expect(JSON.parse(api.request.mock.lastCall?.[1].body)).toEqual({
        month,
        incomeCents: newIncome,
        expenseCents: "600000",
      });
      expect(api.request).toHaveBeenCalledTimes(2);
    },
  );

  it("keeps unknown income blank and refuses an oversized replacement", async () => {
    const user = userEvent.setup();
    api.request.mockResolvedValueOnce(baseline("2099-01", null));
    render(<FinancialCapacitySimulator month="2099-01" />);
    await user.click(
      screen.getByRole("button", { name: "Simular mudança no mês" }),
    );
    await user.click(
      screen.getByRole("checkbox", { name: "Simular nova renda" }),
    );
    const run = screen.getByRole("button", { name: "Simular" });
    const newIncome = screen.getByLabelText("Nova renda mensal");
    expect(screen.getByText(/Informe também a renda do mês/)).toBeTruthy();
    fireEvent.change(newIncome, { target: { value: "800000" } });
    expect(run.hasAttribute("disabled")).toBe(true);
    fireEvent.change(screen.getByLabelText("Renda do mês"), {
      target: { value: "0" },
    });
    expect(run.hasAttribute("disabled")).toBe(false);
    fireEvent.change(newIncome, { target: { value: "100000000000000" } });
    expect(newIncome.getAttribute("aria-invalid")).toBe("true");
    expect(run.hasAttribute("disabled")).toBe(true);
    expect(api.request).toHaveBeenCalledTimes(1);
  });

  it("only runs one named scenario at a time and clears the new total on close", async () => {
    const user = userEvent.setup();
    api.request.mockResolvedValue(baseline());
    render(<FinancialCapacitySimulator month="2099-01" />);
    const trigger = screen.getByRole("button", {
      name: "Simular mudança no mês",
    });
    await user.click(trigger);
    const newIncome = screen.getByRole("checkbox", {
      name: "Simular nova renda",
    });
    const loss = screen.getByRole("checkbox", {
      name: "Simular perda de renda",
    });
    const rent = screen.getByRole("checkbox", {
      name: "Simular troca de aluguel",
    });
    await user.click(loss);
    await user.click(newIncome);
    expect(loss.getAttribute("aria-checked")).toBe("false");
    await user.click(newIncome);
    expect(screen.queryByLabelText("Nova renda mensal")).toBeNull();
    await user.click(newIncome);
    await user.click(rent);
    expect(newIncome.getAttribute("aria-checked")).toBe("false");
    await user.click(newIncome);
    expect(rent.getAttribute("aria-checked")).toBe("false");
    await user.click(loss);
    expect(newIncome.getAttribute("aria-checked")).toBe("false");
    await user.click(newIncome);
    fireEvent.change(screen.getByLabelText("Nova renda mensal"), {
      target: { value: "800000" },
    });
    await user.click(trigger);
    await user.click(trigger);
    await user.click(
      screen.getByRole("checkbox", { name: "Simular nova renda" }),
    );
    expect(
      (screen.getByLabelText("Nova renda mensal") as HTMLInputElement).value,
    ).toBe("");
  });

  it("explains that historical months cannot be simulated", async () => {
    const user = userEvent.setup();
    render(<FinancialCapacitySimulator month="2026-10" />);
    await user.click(
      screen.getByRole("button", { name: "Simular mudança no mês" }),
    );

    expect(screen.getByText(/apenas para o mês atual ou futuros/)).toBeTruthy();
    expect(screen.queryByLabelText("Renda do mês")).toBeNull();
    expect(
      screen.queryByRole("checkbox", { name: "Simular nova renda" }),
    ).toBeNull();
    expect(api.request).not.toHaveBeenCalled();
  });

  it("reports baseline API failures through the existing toast", async () => {
    const user = userEvent.setup();
    api.request.mockRejectedValue(new Error("Falha conhecida."));
    render(<FinancialCapacitySimulator month="2099-01" />);
    await user.click(
      screen.getByRole("button", { name: "Simular mudança no mês" }),
    );

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Falha conhecida."),
    );
  });

  it("uses safe fallback copy when baseline loading rejects without an Error", async () => {
    const user = userEvent.setup();
    api.request.mockRejectedValueOnce("offline");
    render(<FinancialCapacitySimulator month="2099-01" />);
    await user.click(
      screen.getByRole("button", { name: "Simular mudança no mês" }),
    );

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Não foi possível carregar os valores do mês.",
      ),
    );
  });

  it.each([
    ["10000", "2000", "100,00", "20,00"],
    ["0", null, "0,00", "Sem registro"],
    [null, "0", "Sem registro", "0,00"],
  ])(
    "shows confirmed values without converting them into a forecast (%s, %s)",
    async (income, expenses, shownIncome, shownExpenses) => {
      const user = userEvent.setup();
      api.request.mockResolvedValueOnce({
        ...baseline(currentMonth, null, null),
        realizedIncomeCents: income,
        realizedExpenseCents: expenses,
      });
      render(<FinancialCapacitySimulator month={currentMonth} />);
      await user.click(
        screen.getByRole("button", { name: "Simular mudança no mês" }),
      );
      expect(await screen.findByText("Realizado até agora")).toBeTruthy();
      expect(
        screen.getByText("Entradas").parentElement?.querySelector("dd")
          ?.textContent,
      ).toContain(shownIncome);
      expect(
        screen.getByText("Saídas").parentElement?.querySelector("dd")
          ?.textContent,
      ).toContain(shownExpenses);
      expect(screen.getByText(/Não há previsão completa do mês/)).toBeTruthy();
      expect(
        (screen.getByLabelText("Renda do mês") as HTMLInputElement).value,
      ).toBe("");
      expect(
        (screen.getByLabelText("Despesas do mês") as HTMLInputElement).value,
      ).toBe("");
      expect(
        screen
          .getByRole("button", { name: "Simular" })
          .hasAttribute("disabled"),
      ).toBe(true);
      expect(
        screen.queryByText("Saldo previsto antes da simulação"),
      ).toBeNull();
      expect(screen.queryByRole("link", { name: /Estratégia/ })).toBeNull();
    },
  );

  it("identifies a manual scenario instead of promoting a positive balance without a complete forecast", async () => {
    const user = userEvent.setup();
    const partial = {
      ...baseline(currentMonth, "10000", null),
      realizedExpenseCents: "5000",
    };
    api.request.mockResolvedValueOnce(partial).mockResolvedValueOnce({
      ...simulation(currentMonth, "10000", "5000"),
      ...partial,
      simulatedBalanceCents: "5000",
      status: "positive",
      canSimulateStrategy: true,
    });
    render(<FinancialCapacitySimulator month={currentMonth} />);
    await user.click(
      screen.getByRole("button", { name: "Simular mudança no mês" }),
    );
    expect(await screen.findByText("Realizado até agora")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Despesas do mês"), {
      target: { value: "5000" },
    });
    await user.click(screen.getByRole("button", { name: "Simular" }));
    const outcome = await screen.findByText("Saldo do cenário informado");
    expect(outcome.parentElement?.textContent).toContain("50,00");
    expect(screen.getByText("Previsão incompleta")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Estratégia/ })).toBeNull();
  });

  it("shows an unavailable simulation when no baseline or result can be calculated", async () => {
    const user = userEvent.setup();
    const noData = {
      ...baseline("2099-01", null, null),
      incomeCents: "10000",
      expenseCents: "5000",
      baseBalanceCents: null,
      simulatedBalanceCents: null,
      status: "unavailable" as const,
      completeness: "no_data" as const,
    };
    api.request
      .mockResolvedValueOnce(baseline("2099-01", null, null))
      .mockResolvedValueOnce(noData);
    render(<FinancialCapacitySimulator month="2099-01" />);
    await user.click(
      screen.getByRole("button", { name: "Simular mudança no mês" }),
    );
    const income = await screen.findByLabelText("Renda do mês");
    expect(screen.queryByText("Realizado até agora")).toBeNull();
    await user.type(income, "10000");
    await user.type(screen.getByLabelText("Despesas do mês"), "5000");
    await user.click(screen.getByRole("button", { name: "Simular" }));

    expect(await screen.findByText("Sem dados suficientes")).toBeTruthy();
    expect(screen.getByText("Não disponível")).toBeTruthy();
    expect(screen.getByText("Sem valores registrados")).toBeTruthy();
    expect(
      screen.getByText(
        /Valores sem base conhecida não são presumidos como zero/,
      ),
    ).toBeTruthy();
  });

  it("validates an over-limit expense and tolerates unavailable caret positions", async () => {
    const user = userEvent.setup();
    api.request.mockResolvedValueOnce(baseline());
    render(<FinancialCapacitySimulator month="2099-01" />);
    await user.click(
      screen.getByRole("button", { name: "Simular mudança no mês" }),
    );
    const expenses = (await screen.findByLabelText(
      "Despesas do mês",
    )) as HTMLInputElement;
    Object.defineProperty(expenses, "selectionStart", {
      configurable: true,
      get: () => null,
    });
    Object.defineProperty(expenses, "selectionEnd", {
      configurable: true,
      get: () => null,
    });

    fireEvent.change(expenses, { target: { value: "123456789012345" } });

    expect(screen.getByRole("alert").textContent).toContain(
      "Informe até R$ 999.999.999.999,99.",
    );
    expect(expenses.value).toBe("R$ 1.234.567.890.123,45");
    expect(
      screen.getByRole("button", { name: "Simular" }).hasAttribute("disabled"),
    ).toBe(true);
  });

  it("disables the action while the calculation is pending", async () => {
    const user = userEvent.setup();
    let resolveSimulation: ((value: unknown) => void) | undefined;
    api.request.mockResolvedValueOnce(baseline()).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSimulation = resolve;
        }),
    );
    render(<FinancialCapacitySimulator month="2099-01" />);
    await user.click(
      screen.getByRole("button", { name: "Simular mudança no mês" }),
    );
    await screen.findByLabelText("Renda do mês");
    fireEvent.click(screen.getByRole("button", { name: "Simular" }));

    expect(
      screen
        .getByRole("button", { name: "Calculando…" })
        .hasAttribute("disabled"),
    ).toBe(true);
    resolveSimulation?.(simulation());
  });

  it("ignores a late simulation after close and reopen refreshes the baseline", async () => {
    const user = userEvent.setup();
    const pending: { resolve?: (value: unknown) => void } = {};
    api.request
      .mockResolvedValueOnce(baseline("2099-01", "11100", "1000"))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            pending.resolve = resolve;
          }),
      )
      .mockResolvedValueOnce(baseline("2099-01", "22200", "3000"));
    render(<FinancialCapacitySimulator month="2099-01" />);
    const trigger = screen.getByRole("button", {
      name: "Simular mudança no mês",
    });
    await user.click(trigger);
    const income = await screen.findByLabelText("Renda do mês");
    await user.click(screen.getByRole("button", { name: "Simular" }));
    expect(
      await screen.findByRole("button", { name: "Calculando…" }),
    ).toBeTruthy();
    expect(income.hasAttribute("disabled")).toBe(true);

    await user.click(trigger);
    await user.click(trigger);
    expect(await screen.findByLabelText("Renda do mês")).toHaveProperty(
      "value",
      "R$ 222,00",
    );
    expect(screen.getByLabelText("Despesas do mês")).toHaveProperty(
      "value",
      "R$ 30,00",
    );

    pending.resolve?.(simulation("2099-01", "30000", "10000"));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Calculando…" })).toBeNull(),
    );
    expect(screen.queryByText("Saldo com esses valores")).toBeNull();
    expect(screen.queryByRole("link", { name: /Estratégia/ })).toBeNull();
    expect(screen.getByLabelText("Renda do mês")).toHaveProperty(
      "value",
      "R$ 222,00",
    );
  });

  it("ignores a failed calculation after the simulator closes and reopens", async () => {
    const user = userEvent.setup();
    const pending: { reject?: (reason?: unknown) => void } = {};
    api.request
      .mockResolvedValueOnce(baseline("2099-01", "10000", "2000"))
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            pending.reject = reject;
          }),
      )
      .mockResolvedValueOnce(baseline("2099-01", "12000", "3000"));
    render(<FinancialCapacitySimulator month="2099-01" />);
    const trigger = screen.getByRole("button", {
      name: "Simular mudança no mês",
    });
    await user.click(trigger);
    await screen.findByLabelText("Renda do mês");
    await user.click(screen.getByRole("button", { name: "Simular" }));
    await screen.findByRole("button", { name: "Calculando…" });

    await user.click(trigger);
    await user.click(trigger);
    await waitFor(() => expect(api.request).toHaveBeenCalledTimes(3));
    pending.reject?.(new Error("A solicitação antiga falhou."));

    await waitFor(() =>
      expect(screen.getByLabelText("Renda do mês")).toHaveProperty(
        "value",
        "R$ 120,00",
      ),
    );
    expect(toast.error).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Calculando…" })).toBeNull();
  });

  it("ignores an outdated baseline response after close and reopen", async () => {
    const user = userEvent.setup();
    const firstBaseline: { resolve?: (value: unknown) => void } = {};
    api.request
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            firstBaseline.resolve = resolve;
          }),
      )
      .mockResolvedValueOnce(baseline("2099-01", "22200", "3000"));
    render(<FinancialCapacitySimulator month="2099-01" />);
    const trigger = screen.getByRole("button", {
      name: "Simular mudança no mês",
    });
    await user.click(trigger);
    await waitFor(() => expect(api.request).toHaveBeenCalledTimes(1));

    await user.click(trigger);
    await user.click(trigger);
    await waitFor(() => expect(api.request).toHaveBeenCalledTimes(2));
    expect(await screen.findByLabelText("Renda do mês")).toHaveProperty(
      "value",
      "R$ 222,00",
    );

    firstBaseline.resolve?.(baseline("2099-01", "11100", "1000"));
    await waitFor(() =>
      expect(screen.getByLabelText("Renda do mês")).toHaveProperty(
        "value",
        "R$ 222,00",
      ),
    );
  });

  it("ignores an outdated baseline failure after close and reopen", async () => {
    const user = userEvent.setup();
    const firstBaseline: { reject?: (reason?: unknown) => void } = {};
    api.request
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            firstBaseline.reject = reject;
          }),
      )
      .mockResolvedValueOnce(baseline("2099-01", "22200", "3000"));
    render(<FinancialCapacitySimulator month="2099-01" />);
    const trigger = screen.getByRole("button", {
      name: "Simular mudança no mês",
    });
    await user.click(trigger);
    await waitFor(() => expect(api.request).toHaveBeenCalledTimes(1));
    await user.click(trigger);
    await user.click(trigger);
    expect(await screen.findByLabelText("Renda do mês")).toHaveProperty(
      "value",
      "R$ 222,00",
    );

    firstBaseline.reject?.(new Error("Falha da solicitação antiga."));
    await waitFor(() =>
      expect(screen.getByLabelText("Renda do mês")).toHaveProperty(
        "value",
        "R$ 222,00",
      ),
    );
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("reports a simulation API error and restores the action", async () => {
    const user = userEvent.setup();
    api.request
      .mockResolvedValueOnce(baseline())
      .mockRejectedValueOnce(new Error("Falha ao simular."));
    render(<FinancialCapacitySimulator month="2099-01" />);
    await user.click(
      screen.getByRole("button", { name: "Simular mudança no mês" }),
    );
    await screen.findByLabelText("Renda do mês");
    await user.click(screen.getByRole("button", { name: "Simular" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Falha ao simular."),
    );
    expect(screen.getByRole("button", { name: "Simular" })).toBeTruthy();
  });

  it("uses a safe fallback for non-Error simulation failures", async () => {
    const user = userEvent.setup();
    api.request
      .mockResolvedValueOnce(baseline())
      .mockRejectedValueOnce("offline");
    render(<FinancialCapacitySimulator month="2099-01" />);
    await user.click(
      screen.getByRole("button", { name: "Simular mudança no mês" }),
    );
    await screen.findByLabelText("Renda do mês");
    await user.click(screen.getByRole("button", { name: "Simular" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Não foi possível simular a capacidade mensal.",
      ),
    );
  });
});

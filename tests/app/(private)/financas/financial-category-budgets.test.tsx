// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { FinancialCategoryBudgets } from "@/app/(private)/financas/_components/financial-category-budgets";
import { QueryClientWrapper } from "../../../utils/query-client-wrapper";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client", () => ({ apiRequest: request }));

const category = {
  id: "expense-1",
  kind: "EXPENSE",
  name: "Alimentação",
  active: true,
};
const props = {
  month: "2026-12",
  monthLabel: "dezembro de 2026",
  categories: [
    category,
    { ...category, id: "income-2", kind: "INCOME", name: "Salário" },
  ],
  expenses: [
    { categoryId: category.id, amount: "175.75" },
    { categoryId: "unrelated-expense", amount: "400.00" },
  ],
};

afterEach(() => {
  cleanup();
  request.mockReset();
});

it("sets a limit using keyboard and compares only the category's registered spend", async () => {
  const user = userEvent.setup();
  let budgets: { categoryId: string; amount: string }[] = [];
  request.mockImplementation(async (_url, init) => {
    if (init?.method === "PUT") {
      const body = JSON.parse(init.body);
      expect(body).toEqual({
        month: "2026-12",
        categoryId: category.id,
        amount: "300.00",
      });
      budgets = [{ categoryId: category.id, amount: "300.00" }];
      return { ok: true };
    }
    return { budgets };
  });
  render(<FinancialCategoryBudgets {...props} />, {
    wrapper: QueryClientWrapper,
  });

  const action = await screen.findByRole("button", { name: "Definir limite" });
  action.focus();
  await user.keyboard("{Enter}");
  const select = screen.getByRole("combobox", { name: "Categoria" });
  select.focus();
  await user.keyboard("{ArrowDown}");
  const categoryOption = await screen.findByRole("option", {
    name: "Alimentação",
  });
  expect(screen.queryByRole("option", { name: "Salário" })).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(categoryOption));
  await user.keyboard("{Enter}");
  await user.type(
    screen.getByRole("textbox", { name: "Limite (R$)" }),
    "300,00",
  );
  await user.click(screen.getByRole("button", { name: "Salvar limite" }));

  expect(await screen.findByText(/Restam R\$\s*124,25/)).toBeTruthy();
  expect(screen.getByText(/R\$\s*175,75 gastos de R\$\s*300,00/)).toBeTruthy();
  expect(
    screen.getByText("Só entram gastos registrados neste mês."),
  ).toBeTruthy();
  expect(
    screen
      .getByRole("progressbar", { name: "Gasto registrado em Alimentação" })
      .getAttribute("aria-valuenow"),
  ).toBe("58.5");
});

it("shows the excess as text and can remove an existing limit", async () => {
  const user = userEvent.setup();
  let budgets = [{ categoryId: category.id, amount: "100.00" }];
  request.mockImplementation(async (_url, init) => {
    if (init?.method === "DELETE") {
      expect(JSON.parse(init.body)).toEqual({
        month: props.month,
        categoryId: category.id,
      });
      budgets = [];
      return { ok: true };
    }
    return { budgets };
  });
  render(<FinancialCategoryBudgets {...props} />, {
    wrapper: QueryClientWrapper,
  });
  expect(await screen.findByText(/Passou R\$\s*75,75 do limite/)).toBeTruthy();
  expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(
    "100",
  );
  await user.click(
    screen.getByRole("button", { name: "Editar limite de Alimentação" }),
  );
  expect(
    (screen.getByRole("textbox", { name: "Limite (R$)" }) as HTMLInputElement)
      .value,
  ).toBe("100,00");
  await user.click(screen.getByRole("button", { name: "Remover limite" }));
  expect(
    await screen.findByText("Nenhum limite definido para este mês."),
  ).toBeTruthy();
});

it("loads different limits for another month", async () => {
  request.mockImplementation(async (url: string) => ({
    budgets: url.endsWith("2026-11")
      ? [{ categoryId: category.id, amount: "175.75" }]
      : [],
  }));
  const { rerender } = render(
    <FinancialCategoryBudgets key="12" {...props} />,
    { wrapper: QueryClientWrapper },
  );
  expect(
    await screen.findByText("Nenhum limite definido para este mês."),
  ).toBeTruthy();
  rerender(
    <FinancialCategoryBudgets
      key="11"
      {...props}
      month="2026-11"
      monthLabel="novembro de 2026"
    />,
  );
  expect(await screen.findByText("Limite atingido")).toBeTruthy();
  expect(screen.getByText("novembro de 2026")).toBeTruthy();
});

it("keeps an invalid limit local and does not send it", async () => {
  request.mockResolvedValue({
    budgets: [{ categoryId: category.id, amount: "100.00" }],
  });
  const user = userEvent.setup();
  render(<FinancialCategoryBudgets {...props} />, {
    wrapper: QueryClientWrapper,
  });
  await user.click(
    await screen.findByRole("button", { name: "Editar limite de Alimentação" }),
  );
  const amount = screen.getByRole("textbox", { name: "Limite (R$)" });
  await user.clear(amount);
  await user.type(amount, "0");
  await user.click(screen.getByRole("button", { name: "Salvar limite" }));
  expect(
    await screen.findByText("Digite um valor maior que zero."),
  ).toBeTruthy();
  expect(request).toHaveBeenCalledOnce();
});

it("recovers from a load error and handles an empty list without categories", async () => {
  request
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue({ budgets: [] });
  const user = userEvent.setup();
  render(<FinancialCategoryBudgets {...props} categories={[]} />, {
    wrapper: QueryClientWrapper,
  });
  expect(await screen.findByRole("alert")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
  expect(
    await screen.findByText(
      "Cadastre uma categoria de despesa para definir um limite.",
    ),
  ).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Definir limite" })).toBeNull();
});

it("keeps budgets without a matching registration or category and confirms no assigned spend", async () => {
  request.mockResolvedValue({
    budgets: [
      { categoryId: "missing", amount: "300.00" },
      { categoryId: category.id, amount: "123.00" },
      { categoryId: "zz-otherwise", amount: "60.00" },
    ],
  });
  const user = userEvent.setup();
  render(
    <FinancialCategoryBudgets
      {...props}
      expenses={[{ categoryId: category.id, amount: "unavailable" }]}
    />,
    { wrapper: QueryClientWrapper },
  );
  expect(await screen.findByText(/Restam R\$\s*300,00/)).toBeTruthy();
  expect(
    screen
      .getAllByRole("progressbar")
      .every((bar) => bar.getAttribute("aria-valuenow") === "0"),
  ).toBe(true);
  await user.click(
    screen.getAllByRole("button", { name: "Editar limite de Categoria" })[0]!,
  );
  expect(screen.getByRole("dialog")).toBeTruthy();
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("checks missing/invalid input, normalizes common Brazilian grouping and retains the draft after a save fails", async () => {
  request.mockImplementation(async (_url, init) => {
    if (init?.method === "PUT") {
      expect(JSON.parse(init.body).amount).toBe("1234.50");
      throw new Error("Não foi possível salvar agora.");
    }
    return { budgets: [] };
  });
  const user = userEvent.setup();
  render(<FinancialCategoryBudgets {...props} />, {
    wrapper: QueryClientWrapper,
  });
  await user.click(
    await screen.findByRole("button", { name: "Definir limite" }),
  );
  const submit = screen.getByRole("button", { name: "Salvar limite" });
  await user.click(submit);
  expect(screen.getByText("Escolha uma categoria.")).toBeTruthy();
  const select = screen.getByRole("combobox", { name: "Categoria" });
  select.focus();
  await user.keyboard("{ArrowDown}");
  const option = await screen.findByRole("option", { name: "Alimentação" });
  await waitFor(() => expect(document.activeElement).toBe(option));
  await user.keyboard("{Enter}");
  const amount = screen.getByRole("textbox", { name: "Limite (R$)" });
  await user.type(amount, "ab");
  await user.click(submit);
  expect(screen.getByText("Digite um valor maior que zero.")).toBeTruthy();
  expect(request).toHaveBeenCalledOnce();
  await user.clear(amount);
  await user.type(amount, "1.234,50");
  await user.click(submit);
  expect(
    await screen.findByText("Não foi possível salvar agora."),
  ).toBeTruthy();
  expect((amount as HTMLInputElement).value).toBe("1.234,50");
});

it("does not submit a second mutation while saving", async () => {
  let release!: (value: unknown) => void;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  request.mockImplementation(async (_url, init) =>
    init?.method === "PUT"
      ? pending
      : { budgets: [{ categoryId: category.id, amount: "100.00" }] },
  );
  const user = userEvent.setup();
  render(<FinancialCategoryBudgets {...props} />, {
    wrapper: QueryClientWrapper,
  });
  await user.click(
    await screen.findByRole("button", { name: "Editar limite de Alimentação" }),
  );
  const form = screen
    .getByRole("button", { name: "Salvar limite" })
    .closest("form")!;
  fireEvent.submit(form);
  expect(
    (
      (await screen.findByRole("button", {
        name: "Salvando…",
      })) as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  fireEvent.submit(form);
  expect(
    request.mock.calls.filter(([, init]) => init?.method === "PUT"),
  ).toHaveLength(1);
  release({ ok: true });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("keeps the limits heading visible without requesting budgets before the month loads", async () => {
  request.mockResolvedValue({ budgets: [] });
  const view = render(<FinancialCategoryBudgets {...props} loadingOverview />, {
    wrapper: QueryClientWrapper,
  });
  const heading = screen.getByRole("heading", {
    name: "Limites por categoria",
  });
  expect(screen.getByRole("status").textContent).toContain(
    "Carregando limites",
  );
  expect(request).not.toHaveBeenCalled();
  view.rerender(<FinancialCategoryBudgets {...props} />);
  expect(
    await screen.findByRole("button", { name: "Definir limite" }),
  ).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Limites por categoria" })).toBe(
    heading,
  );
});

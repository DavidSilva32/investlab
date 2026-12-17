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
import { getTodayDateIso } from "@/components/ui/date-picker-field";
import { useState } from "react";
import { QueryClientWrapper } from "../../../utils/query-client-wrapper";
import type { ReactNode } from "react";

const api = vi.hoisted(() => ({ request: vi.fn(), withResponse: vi.fn() }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/api-client", () => ({
  apiRequest: api.request,
  apiRequestWithResponse: api.withResponse,
}));
vi.mock("sonner", () => ({ toast }));
import { FinancialEntryDialog } from "@/app/(private)/financas/_components/financial-entry-dialog";

const renderDialog = (ui: ReactNode) =>
  render(<QueryClientWrapper>{ui}</QueryClientWrapper>);

function StatefulEntryDialog() {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Abrir lançamento
      </button>
      <FinancialEntryDialog
        open={open}
        onOpenChange={setOpen}
        categories={categories}
        entry={null}
        onSaved={() => {}}
      />
    </>
  );
}

const categories = [
  {
    id: "24e0fa40-0563-4e4e-a52e-64fab0e6f79f",
    kind: "EXPENSE" as const,
    name: "Moradia",
    active: true,
  },
  {
    id: "34e0fa40-0563-4e4e-a52e-64fab0e6f79f",
    kind: "EXPENSE" as const,
    name: "Fatura do cartão",
    active: true,
  },
  {
    id: "e9f0fa40-0563-4e4e-a52e-64fab0e6f79f",
    kind: "INCOME" as const,
    name: "Salário",
    active: true,
  },
  {
    id: "a9f0fa40-0563-4e4e-a52e-64fab0e6f79f",
    kind: "INCOME" as const,
    name: "Oculta",
    active: false,
  },
];

afterEach(() => {
  cleanup();
  api.request.mockReset();
  api.withResponse.mockReset();
  toast.success.mockReset();
  toast.error.mockReset();
});

async function revealPlanning(user: ReturnType<typeof userEvent.setup>) {
  const button = screen.getByRole("button", {
    name: /^(Planejar para depois|Planejamento)$/,
  });
  if (button.getAttribute("aria-expanded") === "false")
    await user.click(button);
}

async function revealRecurrence(user: ReturnType<typeof userEvent.setup>) {
  const button = screen.getByRole("button", {
    name: /^(Esta conta|Este recebimento) se repete\?/,
  });
  if (button.getAttribute("aria-expanded") === "false")
    await user.click(button);
}

describe("FinancialEntryDialog", () => {
  it("starts with a compact form and reveals optional controls without saving", async () => {
    const user = userEvent.setup();
    renderDialog(
      <FinancialEntryDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        entry={null}
        onSaved={() => {}}
      />,
    );

    expect(
      screen.getByRole("dialog", { name: "Novo lançamento" }),
    ).toBeTruthy();
    expect(screen.getAllByRole("combobox")).toHaveLength(1);
    expect(
      screen
        .getByRole("button", { name: "Gastei" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      screen
        .getByRole("button", { name: "Recebi" })
        .getAttribute("aria-pressed"),
    ).toBe("false");
    expect(screen.getAllByLabelText("Valor (R$)")).toHaveLength(1);
    expect(screen.queryByLabelText("Data prevista")).toBeNull();
    expect(screen.getByLabelText("Quando?")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(
      screen.queryByRole("combobox", { name: "Situação do lançamento" }),
    ).toBeNull();
    expect(
      screen.queryByRole("checkbox", {
        name: "Criar recorrência para este lançamento",
      }),
    ).toBeNull();
    await revealPlanning(user);
    expect(
      screen.getByRole("combobox", { name: "Situação do lançamento" }),
    ).toBeTruthy();
    await revealRecurrence(user);
    expect(
      screen.getByRole("checkbox", {
        name: "Criar recorrência para este lançamento",
      }),
    ).toBeTruthy();
    expect(api.request).not.toHaveBeenCalled();
  });

  it("uses the local calendar day for ordinary launches and retains explicit edits", async () => {
    const user = userEvent.setup();
    vi.setSystemTime(new Date(2026, 11, 16, 23, 45));
    try {
      renderDialog(<StatefulEntryDialog />);
      const date = screen.getByLabelText("Quando?");
      expect(date).toHaveProperty("value", "16/12/2026");
      await user.clear(date);
      expect(date).toHaveProperty("value", "");
      await user.type(date, "15/12/2026");
      expect(date).toHaveProperty("value", "15/12/2026");
      await user.click(screen.getByRole("button", { name: "Cancelar" }));
      vi.setSystemTime(new Date(2026, 11, 17, 0, 15));
      await user.click(
        screen.getByRole("button", { name: "Abrir lançamento" }),
      );
      expect(screen.getByLabelText("Quando?")).toHaveProperty(
        "value",
        "17/12/2026",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not prefill a date while creating a launch in another calendar month", () => {
    renderDialog(
      <FinancialEntryDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        calendarMonth="2000-11"
        entry={null}
        onSaved={() => {}}
      />,
    );
    expect(screen.getByLabelText("Quando?")).toHaveProperty("value", "");
  });

  it("lists common categories first and supports keyboard search into special entries", async () => {
    const user = userEvent.setup();
    const expense = { kind: "EXPENSE" as const, active: true };
    renderDialog(
      <FinancialEntryDialog
        open
        onOpenChange={() => {}}
        categories={[
          { ...expense, id: "special", name: "Transferências enviadas" },
          { ...expense, id: "house", name: "Moradia" },
          { ...expense, id: "food", name: "Alimentação" },
          { ...expense, id: "custom", name: "Fatura do cartão" },
        ]}
        entry={null}
        onSaved={() => {}}
      />,
    );
    const select = screen.getByRole("combobox", { name: "Categoria" });
    await user.click(select);
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual([
      "Alimentação",
      "Moradia",
      "Fatura do cartão",
      "Transferências enviadas",
    ]);
    expect(screen.getByText("Categorias do dia a dia")).toBeTruthy();
    expect(
      screen.getByText("Transferências, investimentos e casos especiais"),
    ).toBeTruthy();
    await user.type(
      screen.getByLabelText("Buscar categoria"),
      "transferencias",
    );
    await user.keyboard("{Enter}");
    await waitFor(() =>
      expect(select.textContent).toContain("Transferências enviadas"),
    );
  });

  it("clears draft data when reopening the new-entry form after cancelling", async () => {
    const user = userEvent.setup();
    renderDialog(<StatefulEntryDialog />);

    await user.click(screen.getByRole("button", { name: "Recebi" }));
    fireEvent.change(screen.getByLabelText("Descrição"), {
      target: { value: "Renda anterior" },
    });
    fireEvent.change(screen.getByLabelText("Valor (R$)"), {
      target: { value: "3990" },
    });
    await user.clear(screen.getByLabelText("Quando?"));
    await user.type(screen.getByLabelText("Quando?"), "02122026");
    await user.click(screen.getByRole("combobox", { name: "Categoria" }));
    await user.click(screen.getByRole("option", { name: "Salário" }));
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await user.click(screen.getByRole("button", { name: "Abrir lançamento" }));

    expect(
      screen
        .getByRole("button", { name: "Gastei" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getByLabelText("Descrição")).toHaveProperty("value", "");
    expect(screen.getByLabelText("Valor (R$)")).toHaveProperty("value", "");
    expect(screen.getByLabelText("Quando?")).toHaveProperty(
      "value",
      getTodayDateIso().split("-").reverse().join("/"),
    );
    expect(
      screen.getByRole("combobox", { name: "Categoria" }).textContent,
    ).not.toContain("Salário");
    expect(api.request).not.toHaveBeenCalled();
  });

  it("shows inline errors and focuses the first missing field only after an explicit save attempt", async () => {
    const user = userEvent.setup();
    renderDialog(
      <FinancialEntryDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        entry={null}
        onSaved={() => {}}
      />,
    );
    const expense = screen.getByRole("button", { name: "Gastei" });
    await user.click(expense);
    expect(expense.getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("alert")).toBeNull();

    await user.clear(screen.getByLabelText("Quando?"));
    await user.click(screen.getByRole("button", { name: "Salvar lançamento" }));
    const description = screen.getByLabelText("Descrição");
    await waitFor(() => expect(document.activeElement).toBe(description));
    expect(description.getAttribute("aria-describedby")).toBe(
      "entry-description-error",
    );
    expect(screen.getByText("Informe quando aconteceu.")).toBeTruthy();
    const categoryInput = screen.getByRole("combobox", { name: "Categoria" });
    expect(categoryInput.getAttribute("aria-describedby")).toBe(
      "entry-category-error",
    );
    expect(categoryInput.getAttribute("aria-invalid")).toBe("true");
    expect(api.request).not.toHaveBeenCalled();

    await user.type(description, "Compra na Shopee");
    await user.type(screen.getByLabelText("Valor (R$)"), "3990");
    await user.clear(screen.getByLabelText("Quando?"));
    await user.type(screen.getByLabelText("Quando?"), "31/02/2026");
    await user.click(screen.getByRole("button", { name: "Salvar lançamento" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByLabelText("Quando?")),
    );
    expect(
      screen.getByText("Digite uma data válida no formato dd/mm/aaaa."),
    ).toBeTruthy();
    await user.clear(screen.getByLabelText("Quando?"));
    await user.type(screen.getByLabelText("Quando?"), "02/12/2026");
    await user.click(screen.getByRole("button", { name: "Salvar lançamento" }));
    await waitFor(() => expect(document.activeElement).toBe(categoryInput));
    expect(api.request).not.toHaveBeenCalled();
  });

  it("requires a planned pair when a new recurrence has neither dates nor values", async () => {
    const user = userEvent.setup();
    renderDialog(
      <FinancialEntryDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        entry={null}
        onSaved={() => {}}
      />,
    );
    await revealPlanning(user);
    await user.click(
      screen.getByRole("combobox", { name: "Situação do lançamento" }),
    );
    await user.click(
      screen.getByRole("option", { name: "Só planejar para depois" }),
    );
    await revealRecurrence(user);
    await user.click(
      screen.getByRole("checkbox", {
        name: "Criar recorrência para este lançamento",
      }),
    );
    await user.type(screen.getByLabelText("Descrição"), "Planejamento");
    await user.click(screen.getByRole("combobox", { name: "Categoria" }));
    await user.click(screen.getByRole("option", { name: "Moradia" }));
    await user.click(screen.getByRole("button", { name: "Salvar lançamento" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByLabelText("Valor (R$)", { selector: "#expected-amount" }),
      ),
    );
    expect(screen.getByText("Informe a data prevista.")).toBeTruthy();
    expect(screen.queryByText("Informe quando aconteceu.")).toBeNull();
    expect(api.request).not.toHaveBeenCalled();
  });

  it("rejects an invalid optional planned date even with a valid realized pair", async () => {
    const user = userEvent.setup();
    renderDialog(
      <FinancialEntryDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        entry={null}
        onSaved={() => {}}
      />,
    );
    await user.type(screen.getByLabelText("Descrição"), "Compra teste");
    await user.click(screen.getByRole("combobox", { name: "Categoria" }));
    await user.click(screen.getByRole("option", { name: "Moradia" }));
    await user.type(screen.getByLabelText("Valor (R$)"), "3990");
    await user.clear(screen.getByLabelText("Quando?"));
    await user.type(screen.getByLabelText("Quando?"), "02/12/2026");
    await revealRecurrence(user);
    await user.click(
      screen.getByRole("checkbox", {
        name: "Criar recorrência para este lançamento",
      }),
    );
    const plannedDate = screen.getByLabelText("Data prevista");
    await user.type(plannedDate, "31/02/2026");
    await user.click(screen.getByRole("button", { name: "Salvar lançamento" }));
    await waitFor(() => expect(document.activeElement).toBe(plannedDate));
    expect(
      screen.getByText("Digite uma data válida no formato dd/mm/aaaa."),
    ).toBeTruthy();
    expect(api.request).not.toHaveBeenCalled();
  });

  it("does not submit again while a valid save is already pending", async () => {
    const user = userEvent.setup();
    let finish: (() => void) | undefined;
    api.request.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    renderDialog(
      <FinancialEntryDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        entry={{
          id: "entry-pending",
          kind: "EXPENSE",
          description: "Shopee",
          categoryId: categories[0].id,
          categoryName: "Moradia",
          expectedAmount: null,
          expectedDate: null,
          actualAmount: "39.90",
          actualDate: "2026-12-02",
        }}
        onSaved={() => {}}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Salvar lançamento" }));
    const busy = screen.getByRole("button", { name: "Salvando…" });
    expect(busy.hasAttribute("disabled")).toBe(true);
    fireEvent.submit(busy.closest("form")!);
    expect(api.request).toHaveBeenCalledOnce();
    finish?.();
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Lançamento atualizado."),
    );
  });

  it("restores the combined planned and realized mode when editing a completed entry", () => {
    renderDialog(
      <FinancialEntryDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        entry={{
          id: "entry-both",
          kind: "EXPENSE",
          description: "Aluguel",
          categoryId: categories[0].id,
          categoryName: "Moradia",
          expectedAmount: "550.00",
          expectedDate: "2026-10-01",
          actualAmount: "560.00",
          actualDate: "2026-10-03",
        }}
        onSaved={() => {}}
      />,
    );

    expect(
      screen.getByRole("combobox", { name: "Situação do lançamento" })
        .textContent,
    ).toContain("Comparar o que planejei com o que paguei");
    expect(screen.getByLabelText("Data prevista")).toBeTruthy();
    expect(screen.getByLabelText("Quando?")).toBeTruthy();
  });

  it("filters categories by movement and saves an actual-only income", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    const onOpenChange = vi.fn();
    api.request.mockResolvedValue({});
    renderDialog(
      <FinancialEntryDialog
        open
        onOpenChange={onOpenChange}
        categories={categories}
        entry={null}
        onSaved={onSaved}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Recebi" }));
    await user.click(screen.getByRole("combobox", { name: "Categoria" }));
    expect(await screen.findByRole("option", { name: "Salário" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: "Moradia" })).toBeNull();
    expect(screen.queryByRole("option", { name: "Oculta" })).toBeNull();
    await user.click(screen.getByRole("option", { name: "Salário" }));
    await user.type(screen.getByLabelText("Descrição"), "Salário mensal");
    await user.type(
      screen.getByLabelText("Valor (R$)", { selector: "#actual-amount" }),
      "500000",
    );
    await user.clear(screen.getByLabelText("Quando?"));
    await user.type(screen.getByLabelText("Quando?"), "05/10/2026");
    await user.click(screen.getByRole("button", { name: "Salvar lançamento" }));

    await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
    expect(api.request).toHaveBeenCalledWith(
      "/api/financial-entries",
      expect.objectContaining({ method: "POST" }),
      "Não foi possível salvar o lançamento.",
    );
    const [, options] = api.request.mock.calls[0];
    expect(JSON.parse(options.body as string)).toMatchObject({
      kind: "INCOME",
      description: "Salário mensal",
      categoryId: "e9f0fa40-0563-4e4e-a52e-64fab0e6f79f",
      expectedAmount: null,
      expectedDate: null,
      actualAmount: 5000,
      actualDate: "2026-10-05",
    });
    expect(onSaved).toHaveBeenCalledOnce();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("shows the category icon beside its name in the launch selector", async () => {
    const user = userEvent.setup();
    renderDialog(
      <FinancialEntryDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        entry={null}
        onSaved={() => {}}
      />,
    );

    await user.click(screen.getByRole("combobox", { name: "Categoria" }));
    const option = await screen.findByRole("option", { name: "Moradia" });
    expect(option.querySelector("svg")).toBeTruthy();
  });

  it("saves an expected-only expense with its due date", async () => {
    const user = userEvent.setup();
    api.request.mockResolvedValue({});
    renderDialog(
      <FinancialEntryDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        entry={null}
        onSaved={() => {}}
      />,
    );

    await revealPlanning(user);
    await user.click(
      screen.getByRole("combobox", { name: "Situação do lançamento" }),
    );
    await user.click(
      await screen.findByRole("option", { name: "Só planejar para depois" }),
    );
    await user.type(screen.getByLabelText("Descrição"), "Aluguel");
    await user.click(screen.getByRole("combobox", { name: "Categoria" }));
    await user.click(await screen.findByRole("option", { name: "Moradia" }));
    await user.type(
      screen.getByLabelText("Valor (R$)", { selector: "#expected-amount" }),
      "55000",
    );
    expect(
      (
        screen.getByLabelText("Valor (R$)", {
          selector: "#expected-amount",
        }) as HTMLInputElement
      ).value,
    ).toBe("R$ 550,00");
    await user.type(screen.getByLabelText("Data prevista"), "05/10/2026");
    await user.click(screen.getByRole("button", { name: "Salvar lançamento" }));

    const [, options] = api.request.mock.calls[0];
    expect(JSON.parse(options.body as string)).toMatchObject({
      description: "Aluguel",
      expectedAmount: 550,
      expectedDate: "2026-10-05",
      actualAmount: null,
      actualDate: null,
    });
  });

  it("formats and parses decimal monetary amounts", async () => {
    const user = userEvent.setup();
    api.request.mockResolvedValue({});
    renderDialog(
      <FinancialEntryDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        entry={null}
        onSaved={() => {}}
      />,
    );

    await revealPlanning(user);
    await user.click(
      screen.getByRole("combobox", { name: "Situação do lançamento" }),
    );
    await user.click(
      await screen.findByRole("option", { name: "Só planejar para depois" }),
    );
    await user.type(screen.getByLabelText("Descrição"), "Conta de luz");
    await user.click(screen.getByRole("combobox", { name: "Categoria" }));
    await user.click(await screen.findByRole("option", { name: "Moradia" }));
    const amountInput = screen.getByLabelText("Valor (R$)", {
      selector: "#expected-amount",
    }) as HTMLInputElement;
    await user.type(amountInput, "12345");
    expect(amountInput.value).toBe("R$ 123,45");
    await user.type(screen.getByLabelText("Data prevista"), "05/10/2026");
    await user.click(screen.getByRole("button", { name: "Salvar lançamento" }));

    await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
    const [, options] = api.request.mock.calls[0];
    expect(JSON.parse(options.body as string).expectedAmount).toBe(123.45);
  });

  it("uses the full input range when browser caret positions are unavailable", () => {
    renderDialog(
      <FinancialEntryDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        entry={null}
        onSaved={() => {}}
      />,
    );
    const amountInput = screen.getByLabelText("Valor (R$)", {
      selector: "#actual-amount",
    }) as HTMLInputElement;
    Object.defineProperty(amountInput, "selectionStart", {
      configurable: true,
      get: () => null,
    });
    Object.defineProperty(amountInput, "selectionEnd", {
      configurable: true,
      get: () => null,
    });

    fireEvent.change(amountInput, { target: { value: "1234" } });

    expect(amountInput.value).toBe("R$ 12,34");
  });

  it("shows amount validation for zero values and recurrence verification states", async () => {
    const user = userEvent.setup();
    const view = renderDialog(
      <FinancialEntryDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        entry={null}
        onSaved={() => {}}
        recurrencesLoading
      />,
    );

    await revealRecurrence(user);
    await user.click(
      screen.getByRole("checkbox", {
        name: "Criar recorrência para este lançamento",
      }),
    );
    expect(
      screen.getByText("Verificando recorrências existentes…"),
    ).toBeTruthy();
    view.rerender(
      <QueryClientWrapper>
        <FinancialEntryDialog
          open
          onOpenChange={() => {}}
          categories={categories}
          entry={null}
          onSaved={() => {}}
          recurrencesError
        />
      </QueryClientWrapper>,
    );
    expect(
      screen.getByText("Não foi possível verificar possíveis duplicidades."),
    ).toBeTruthy();

    await user.type(screen.getByLabelText("Descrição"), "Conta de teste");
    await user.type(
      screen.getByLabelText("Valor (R$)", { selector: "#expected-amount" }),
      "0",
    );
    await user.type(screen.getByLabelText("Data prevista"), "10/10/2026");
    await user.type(
      screen.getByLabelText("Valor (R$)", { selector: "#actual-amount" }),
      "0",
    );
    await user.clear(screen.getByLabelText("Quando?"));
    await user.type(screen.getByLabelText("Quando?"), "10/10/2026");

    expect(screen.queryByRole("alert")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Salvar lançamento" }));
    expect(
      screen.getByText("Informe um valor previsto maior que R$ 0,00."),
    ).toBeTruthy();
    expect(
      screen.getByText("Informe um valor maior que R$ 0,00."),
    ).toBeTruthy();
  });

  it("requires amount/date pairs and reports update failures", async () => {
    const user = userEvent.setup();
    const entry = {
      id: "entry-id",
      kind: "EXPENSE" as const,
      description: "Aluguel",
      categoryId: categories[0].id,
      categoryName: "Moradia",
      expectedAmount: "550.00",
      expectedDate: null,
      actualAmount: null,
      actualDate: null,
    };
    api.request.mockRejectedValue(new Error("Falha segura."));
    renderDialog(
      <FinancialEntryDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        entry={entry}
        onSaved={() => {}}
      />,
    );

    expect(screen.queryByRole("alert")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Salvar lançamento" }));
    expect(screen.getByText("Informe a data prevista.")).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByLabelText("Data prevista"),
      ),
    );
    expect(api.request).not.toHaveBeenCalled();
    expect(
      (
        screen.getByLabelText("Valor (R$)", {
          selector: "#expected-amount",
        }) as HTMLInputElement
      ).value,
    ).toBe("R$ 550,00");
    expect(
      screen
        .getByRole("button", { name: "Salvar lançamento" })
        .hasAttribute("disabled"),
    ).toBe(false);
    await user.type(screen.getByLabelText("Data prevista"), "10/10/2026");
    await user.click(screen.getByRole("button", { name: "Salvar lançamento" }));
    const [, options] = api.request.mock.calls[0];
    expect(JSON.parse(options.body as string).expectedAmount).toBe(550);
    expect(toast.error).toHaveBeenCalledWith("Falha segura.");
    expect(api.request).toHaveBeenLastCalledWith(
      "/api/financial-entries",
      expect.objectContaining({ method: "PATCH" }),
      "Não foi possível salvar o lançamento.",
    );
  });

  it("reports both incomplete date pairs and a safe fallback for save errors", async () => {
    const user = userEvent.setup();
    api.request.mockRejectedValue("offline");
    renderDialog(
      <FinancialEntryDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        entry={null}
        onSaved={() => {}}
      />,
    );

    await revealPlanning(user);
    await user.click(
      screen.getByRole("combobox", { name: "Situação do lançamento" }),
    );
    await user.click(
      await screen.findByRole("option", {
        name: "Comparar o que planejei com o que paguei",
      }),
    );
    await user.type(screen.getByLabelText("Data prevista"), "10/10/2026");
    await user.click(screen.getByRole("button", { name: "Salvar lançamento" }));
    expect(
      screen.getByText("Informe um valor previsto maior que R$ 0,00."),
    ).toBeTruthy();
    await user.clear(screen.getByLabelText("Data prevista"));
    await user.clear(screen.getByLabelText("Quando?"));
    await user.type(screen.getByLabelText("Quando?"), "11/10/2026");
    expect(
      screen.getByText("Informe um valor maior que R$ 0,00."),
    ).toBeTruthy();
    await revealPlanning(user);
    await user.click(
      screen.getByRole("combobox", { name: "Situação do lançamento" }),
    );
    await user.click(
      await screen.findByRole("option", { name: "Já aconteceu" }),
    );

    await user.type(screen.getByLabelText("Descrição"), "Conta de luz");
    await user.click(screen.getByRole("combobox", { name: "Categoria" }));
    await user.click(await screen.findByRole("option", { name: "Moradia" }));
    await user.type(
      screen.getByLabelText("Valor (R$)", { selector: "#actual-amount" }),
      "12000",
    );
    await user.click(screen.getByRole("button", { name: "Salvar lançamento" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Não foi possível salvar o lançamento.",
      ),
    );
  });

  it("searches and selects a category from the fixed catalog", async () => {
    const user = userEvent.setup();
    api.request.mockResolvedValue({});
    renderDialog(
      <FinancialEntryDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        entry={null}
        onSaved={() => {}}
      />,
    );
    await user.click(screen.getByRole("combobox", { name: "Categoria" }));
    await user.type(screen.getByLabelText("Buscar categoria"), "fatura");
    await user.click(
      await screen.findByRole("option", { name: "Fatura do cartão" }),
    );
    await user.type(
      screen.getByLabelText("Descrição"),
      "Fatura do cartão Inter",
    );
    await revealPlanning(user);
    await user.click(
      screen.getByRole("combobox", { name: "Situação do lançamento" }),
    );
    await user.click(
      await screen.findByRole("option", { name: "Só planejar para depois" }),
    );
    await user.type(
      screen.getByLabelText("Valor (R$)", { selector: "#expected-amount" }),
      "18000",
    );
    await user.type(screen.getByLabelText("Data prevista"), "05/10/2026");
    await user.click(screen.getByRole("button", { name: "Salvar lançamento" }));
    await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
    const [, entryOptions] = api.request.mock.calls[0];
    expect(JSON.parse(entryOptions.body as string).categoryId).toBe(
      "34e0fa40-0563-4e4e-a52e-64fab0e6f79f",
    );
    expect(api.withResponse).not.toHaveBeenCalled();
  });

  it("explains essential expenses and resets the flag when recurrence is disabled or changed to income", async () => {
    const user = userEvent.setup();
    renderDialog(
      <FinancialEntryDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        entry={null}
        onSaved={() => {}}
      />,
    );

    expect(
      screen.queryByRole("checkbox", {
        name: "Marcar recorrência como despesa essencial",
      }),
    ).toBeNull();
    await revealRecurrence(user);
    const createRecurrence = screen.getByRole("checkbox", {
      name: "Criar recorrência para este lançamento",
    });
    await user.click(createRecurrence);

    const essential = screen.getByRole("checkbox", {
      name: "Marcar recorrência como despesa essencial",
    });
    expect(essential.getAttribute("aria-checked")).toBe("false");
    const help = screen.getByRole("button", {
      name: "Ajuda sobre despesa essencial",
    });
    await user.click(help);
    expect(
      await screen.findByText(
        "Marque gastos necessários para manter suas necessidades básicas. Eles compõem a base mensal da sua reserva de emergência.",
      ),
    ).toBeTruthy();

    await user.click(essential);
    expect(essential.getAttribute("aria-checked")).toBe("true");
    await user.click(createRecurrence);
    expect(
      screen.queryByRole("checkbox", {
        name: "Marcar recorrência como despesa essencial",
      }),
    ).toBeNull();
    await user.click(createRecurrence);
    expect(
      screen
        .getByRole("checkbox", {
          name: "Marcar recorrência como despesa essencial",
        })
        .getAttribute("aria-checked"),
    ).toBe("false");

    await user.click(screen.getByRole("button", { name: "Recebi" }));
    expect(
      screen.queryByRole("checkbox", {
        name: "Marcar recorrência como despesa essencial",
      }),
    ).toBeNull();
    await user.click(screen.getByRole("button", { name: "Gastei" }));
    expect(
      screen
        .getByRole("checkbox", {
          name: "Marcar recorrência como despesa essencial",
        })
        .getAttribute("aria-checked"),
    ).toBe("false");
  });

  it("sends recurrence configuration with the launch and warns about duplicates", async () => {
    const user = userEvent.setup();
    api.request.mockResolvedValueOnce({ id: "entry-created" });
    renderDialog(
      <FinancialEntryDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        entry={null}
        onSaved={() => {}}
        recurrences={[
          {
            id: "rec-1",
            kind: "EXPENSE",
            description: "ALUGUEL",
            categoryId: categories[0].id,
            amount: "550.00",
            frequency: "MONTHLY",
            firstDueDate: "2026-11-01",
            essential: true,
            active: true,
          },
        ]}
      />,
    );
    await revealPlanning(user);
    await user.click(
      screen.getByRole("combobox", { name: "Situação do lançamento" }),
    );
    await user.click(
      await screen.findByRole("option", { name: "Só planejar para depois" }),
    );
    await user.type(screen.getByLabelText("Descrição"), "Aluguel");
    await user.click(screen.getByRole("combobox", { name: "Categoria" }));
    await user.click(await screen.findByRole("option", { name: "Moradia" }));
    await user.type(
      screen.getByLabelText("Valor (R$)", { selector: "#expected-amount" }),
      "55000",
    );
    await user.type(screen.getByLabelText("Data prevista"), "01/10/2026");
    await revealRecurrence(user);
    await user.click(
      screen.getByRole("checkbox", {
        name: "Criar recorrência para este lançamento",
      }),
    );
    await user.click(
      screen.getByRole("checkbox", {
        name: "Marcar recorrência como despesa essencial",
      }),
    );
    expect(
      screen.getByText(/Já existe uma recorrência ativa parecida/),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Salvar lançamento" }));
    await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
    const [, entryOptions] = api.request.mock.calls[0];
    expect(api.request.mock.calls[0][0]).toBe("/api/financial-entries");
    expect(JSON.parse(entryOptions.body as string)).toMatchObject({
      kind: "EXPENSE",
      description: "Aluguel",
      categoryId: categories[0].id,
      expectedAmount: 550,
      recurrence: {
        frequency: "MONTHLY",
        firstDueDate: "2026-11-01",
        essential: true,
      },
    });
  });

  it("starts recurrence after the latest expected or realized launch date", async () => {
    const user = userEvent.setup();
    api.request.mockResolvedValueOnce({ id: "entry-created" });
    renderDialog(
      <FinancialEntryDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        entry={null}
        onSaved={() => {}}
      />,
    );
    await revealPlanning(user);
    await user.click(
      screen.getByRole("combobox", { name: "Situação do lançamento" }),
    );
    await user.click(
      await screen.findByRole("option", {
        name: "Comparar o que planejei com o que paguei",
      }),
    );
    await user.type(screen.getByLabelText("Descrição"), "Aluguel");
    await user.click(screen.getByRole("combobox", { name: "Categoria" }));
    await user.click(await screen.findByRole("option", { name: "Moradia" }));
    await user.type(
      screen.getByLabelText("Valor (R$)", { selector: "#expected-amount" }),
      "55000",
    );
    await user.type(screen.getByLabelText("Data prevista"), "10/10/2026");
    await user.type(
      screen.getByLabelText("Valor (R$)", { selector: "#actual-amount" }),
      "54000",
    );
    await user.clear(screen.getByLabelText("Quando?"));
    await user.type(screen.getByLabelText("Quando?"), "20/10/2026");
    await revealRecurrence(user);
    await user.click(
      screen.getByRole("checkbox", {
        name: "Criar recorrência para este lançamento",
      }),
    );

    expect(screen.getByText("Próximo vencimento: 20/11/2026")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Salvar lançamento" }));
    await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
    const [, options] = api.request.mock.calls[0];
    expect(JSON.parse(options.body as string).recurrence.firstDueDate).toBe(
      "2026-11-20",
    );
  });

  it("reports failure when the combined launch and recurrence save fails", async () => {
    const user = userEvent.setup();
    api.request.mockRejectedValueOnce(
      new Error("Não foi possível salvar o lançamento."),
    );
    renderDialog(
      <FinancialEntryDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        entry={null}
        onSaved={() => {}}
      />,
    );
    await revealPlanning(user);
    await user.click(
      screen.getByRole("combobox", { name: "Situação do lançamento" }),
    );
    await user.click(
      await screen.findByRole("option", { name: "Só planejar para depois" }),
    );
    await user.type(screen.getByLabelText("Descrição"), "Conta de luz");
    await user.click(screen.getByRole("combobox", { name: "Categoria" }));
    await user.click(await screen.findByRole("option", { name: "Moradia" }));
    await user.type(
      screen.getByLabelText("Valor (R$)", { selector: "#expected-amount" }),
      "20000",
    );
    await user.type(screen.getByLabelText("Data prevista"), "01/10/2026");
    await revealRecurrence(user);
    await user.click(
      screen.getByRole("checkbox", {
        name: "Criar recorrência para este lançamento",
      }),
    );
    await user.click(screen.getByRole("button", { name: "Salvar lançamento" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Não foi possível salvar o lançamento.",
      ),
    );
    expect(api.request).toHaveBeenCalledOnce();
  });

  it("creates a recurrence while editing without moving the current launch into the recurring series", async () => {
    const user = userEvent.setup();
    const existingEntry = {
      id: "entry-existing",
      kind: "EXPENSE" as const,
      description: "Aluguel",
      categoryId: categories[0].id,
      categoryName: "Moradia",
      expectedAmount: "550.00",
      expectedDate: "2026-10-10",
      actualAmount: null,
      actualDate: null,
    };
    api.request.mockResolvedValueOnce({ id: "entry-existing" });
    renderDialog(
      <FinancialEntryDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        entry={existingEntry}
        onSaved={() => {}}
      />,
    );

    await revealRecurrence(user);
    await user.click(
      screen.getByRole("checkbox", {
        name: "Criar recorrência para este lançamento",
      }),
    );
    expect(screen.getByText("Próximo vencimento: 10/11/2026")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Salvar lançamento" }));

    await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
    expect(api.request).toHaveBeenNthCalledWith(
      1,
      "/api/financial-entries",
      expect.objectContaining({ method: "PATCH" }),
      "Não foi possível salvar o lançamento.",
    );
    const entryOptions = api.request.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(entryOptions.body as string)).toMatchObject({
      id: "entry-existing",
      expectedAmount: 550,
      expectedDate: "2026-10-10",
      recurrence: {
        frequency: "MONTHLY",
        firstDueDate: "2026-11-10",
        essential: false,
      },
    });
    expect(toast.success).toHaveBeenCalledWith(
      "Lançamento atualizado e vinculado à recorrência.",
    );
  });

  it("keeps an existing recurrence link when editing its first launch", async () => {
    const user = userEvent.setup();
    api.request.mockResolvedValue({});
    const existingEntry = {
      id: "entry-linked",
      kind: "EXPENSE" as const,
      description: "Aluguel",
      categoryId: categories[0].id,
      categoryName: "Moradia",
      recurrenceId: "rec-linked",
      expectedAmount: "550.00",
      expectedDate: "2026-10-10",
      actualAmount: null,
      actualDate: null,
    };
    renderDialog(
      <FinancialEntryDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        entry={existingEntry}
        onSaved={() => {}}
      />,
    );

    expect(
      screen.getByText("Este lançamento já está vinculado a uma recorrência."),
    ).toBeTruthy();
    expect(
      screen.queryByRole("checkbox", {
        name: "Criar recorrência para este lançamento",
      }),
    ).toBeNull();
    expect(
      (screen.getByRole("button", { name: "Gastei" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByRole("combobox", { name: "Categoria" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    await user.click(screen.getByRole("button", { name: "Salvar lançamento" }));

    await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
    const [, options] = api.request.mock.calls[0];
    expect(JSON.parse(options.body as string)).toMatchObject({
      id: "entry-linked",
      recurrenceId: "rec-linked",
    });
  });

  it("creates a weekly recurrence from a realized-only amount and uses a safe failure fallback", async () => {
    const user = userEvent.setup();
    api.request.mockRejectedValueOnce("offline");
    renderDialog(
      <FinancialEntryDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        entry={null}
        onSaved={() => {}}
      />,
    );
    await user.type(screen.getByLabelText("Descrição"), "Feira semanal");
    await user.click(screen.getByRole("combobox", { name: "Categoria" }));
    await user.click(await screen.findByRole("option", { name: "Moradia" }));
    await user.type(
      screen.getByLabelText("Valor (R$)", { selector: "#actual-amount" }),
      "40000",
    );
    await user.clear(screen.getByLabelText("Quando?"));
    await user.type(screen.getByLabelText("Quando?"), "05/10/2026");
    await revealRecurrence(user);
    await user.click(
      screen.getByRole("checkbox", {
        name: "Criar recorrência para este lançamento",
      }),
    );
    await user.click(
      screen.getByRole("combobox", { name: "Periodicidade da recorrência" }),
    );
    await user.click(await screen.findByRole("option", { name: "Semanal" }));
    expect(screen.getByText("Próximo vencimento: 12/10/2026")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Salvar lançamento" }));

    await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
    const [, entryOptions] = api.request.mock.calls[0];
    expect(JSON.parse(entryOptions.body as string).recurrence).toMatchObject({
      frequency: "WEEKLY",
      firstDueDate: "2026-10-12",
    });
    expect(toast.error).toHaveBeenCalledWith(
      "Não foi possível salvar o lançamento.",
    );
  });

  it("resets recurrence selection and suggested date when closing and reopening a launch", async () => {
    const user = userEvent.setup();
    renderDialog(<StatefulEntryDialog />);
    await revealRecurrence(user);
    const recurrenceCheckbox = screen.getByRole("checkbox", {
      name: "Criar recorrência para este lançamento",
    });

    await user.click(recurrenceCheckbox);
    expect(recurrenceCheckbox.getAttribute("aria-checked")).toBe("true");
    expect(
      screen.getByRole("button", { name: /Esta conta se repete.*Ativada/ }),
    ).toBeTruthy();
    expect(screen.queryByText(/Próximo vencimento:/)).toBeNull();
    const essentialCheckbox = screen.getByRole("checkbox", {
      name: "Marcar recorrência como despesa essencial",
    });
    await user.click(essentialCheckbox);
    expect(essentialCheckbox.getAttribute("aria-checked")).toBe("true");
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await user.click(screen.getByRole("button", { name: "Abrir lançamento" }));

    expect(
      screen.queryByRole("checkbox", {
        name: "Criar recorrência para este lançamento",
      }),
    ).toBeNull();
    await revealRecurrence(user);
    const reopenedCheckbox = screen.getByRole("checkbox", {
      name: "Criar recorrência para este lançamento",
    });
    expect(reopenedCheckbox.getAttribute("aria-checked")).toBe("false");
    expect(screen.queryByText(/Próximo vencimento:/)).toBeNull();
    expect(
      screen.queryByRole("checkbox", {
        name: "Marcar recorrência como despesa essencial",
      }),
    ).toBeNull();
    await user.click(reopenedCheckbox);
    expect(
      screen
        .getByRole("checkbox", {
          name: "Marcar recorrência como despesa essencial",
        })
        .getAttribute("aria-checked"),
    ).toBe("false");
  });

  it("resets a new launch to realized-only mode after closing", async () => {
    const user = userEvent.setup();
    renderDialog(<StatefulEntryDialog />);

    await revealPlanning(user);
    await user.click(
      screen.getByRole("combobox", { name: "Situação do lançamento" }),
    );
    await user.click(
      await screen.findByRole("option", { name: "Só planejar para depois" }),
    );
    expect(
      screen.getByLabelText("Valor (R$)", { selector: "#expected-amount" }),
    ).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await user.click(screen.getByRole("button", { name: "Abrir lançamento" }));

    expect(
      screen.queryByRole("combobox", { name: "Situação do lançamento" }),
    ).toBeNull();
    await revealPlanning(user);
    expect(
      screen.getByRole("combobox", { name: "Situação do lançamento" })
        .textContent,
    ).toBe("Já aconteceu");
    expect(
      screen.queryByLabelText("Valor (R$)", { selector: "#expected-amount" }),
    ).toBeNull();
    expect(
      screen.getByLabelText("Valor (R$)", { selector: "#actual-amount" }),
    ).toBeTruthy();
  });

  it("derives the next recurrence date from the launch date and selected frequency", async () => {
    const user = userEvent.setup();
    api.request.mockResolvedValueOnce({ id: "entry-created" });
    renderDialog(
      <FinancialEntryDialog
        open
        onOpenChange={() => {}}
        categories={categories}
        entry={null}
        onSaved={() => {}}
      />,
    );

    await revealRecurrence(user);
    await user.click(
      screen.getByRole("checkbox", {
        name: "Criar recorrência para este lançamento",
      }),
    );
    await user.type(screen.getByLabelText("Descrição"), "Aluguel");
    await user.click(screen.getByRole("combobox", { name: "Categoria" }));
    await user.click(await screen.findByRole("option", { name: "Moradia" }));
    await user.type(
      screen.getByLabelText("Valor (R$)", { selector: "#expected-amount" }),
      "55000",
    );
    await user.type(screen.getByLabelText("Data prevista"), "10/10/2026");

    expect(screen.getByText("Próximo vencimento: 10/11/2026")).toBeTruthy();
    await user.click(
      screen.getByRole("combobox", {
        name: "Periodicidade da recorrência",
      }),
    );
    await user.click(await screen.findByRole("option", { name: "Trimestral" }));
    expect(screen.getByText("Próximo vencimento: 10/01/2027")).toBeTruthy();
    const expectedDate = screen.getByLabelText(
      "Data prevista",
    ) as HTMLInputElement;
    await user.clear(expectedDate);
    await user.type(expectedDate, "11/11/2026");
    expect(screen.getByText("Próximo vencimento: 11/02/2027")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Salvar lançamento" }));
    await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
    const [, options] = api.request.mock.calls[0];
    expect(JSON.parse(options.body as string).recurrence.firstDueDate).toBe(
      "2027-02-11",
    );
  });
});

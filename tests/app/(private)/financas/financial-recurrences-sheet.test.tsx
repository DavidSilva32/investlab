// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ request: vi.fn() }));
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ apiRequest: api.request }));
vi.mock("sonner", () => ({ toast }));
import { FinancialRecurrencesSheet } from "@/app/(private)/financas/_components/financial-recurrences-sheet";
import { queryKeys } from "@/lib/query-keys";

const activeRecurrence = {
  id: "rent-id",
  kind: "EXPENSE" as "EXPENSE" | "INCOME",
  description: "Aluguel",
  categoryId: null,
  amount: "550.00",
  frequency: "MONTHLY",
  firstDueDate: "2026-10-10",
  essential: true,
  active: true,
};
const endedRecurrence = { ...activeRecurrence, id: "ended-id", active: false };

function renderSheet({
  recurrences = [activeRecurrence],
  loading = false,
  error = null,
  readOnly = false,
  retry = vi.fn(),
  onSaved = vi.fn(),
  onOpenChange = vi.fn(),
  editRecurrenceId,
  onEditRecurrenceHandled = vi.fn(),
}: {
  recurrences?: (typeof activeRecurrence)[];
  loading?: boolean;
  error?: string | null;
  readOnly?: boolean;
  retry?: () => void;
  onSaved?: () => void;
  onOpenChange?: (open: boolean) => void;
  editRecurrenceId?: string;
  onEditRecurrenceHandled?: () => void;
} = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const result = render(
    <QueryClientProvider client={client}>
      <FinancialRecurrencesSheet
        open
        onOpenChange={onOpenChange}
        month="2026-10"
        data={{ recurrences }}
        loading={loading}
        error={error}
        retry={retry}
        categories={[]}
        onSaved={onSaved}
        readOnly={readOnly}
        editRecurrenceId={editRecurrenceId}
        onEditRecurrenceHandled={onEditRecurrenceHandled}
      />
    </QueryClientProvider>,
  );
  return { ...result, client, onSaved, retry };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("FinancialRecurrencesSheet", () => {
  it("keeps the manager compact and provides access to ended templates", () => {
    renderSheet({ recurrences: [activeRecurrence, endedRecurrence] });
    expect(screen.getByText("Gerenciar recorrências")).toBeTruthy();
    const rentEntries = screen.getAllByText("Aluguel");
    expect(rentEntries).toHaveLength(2);
    expect(rentEntries[0].parentElement?.parentElement?.textContent).toContain(
      "Mensal · Essencial",
    );
    expect(screen.getByText(/Encerrada/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Novo" })).toBeNull();
    expect(screen.queryByText(/Ocorrências de/)).toBeNull();
    expect(screen.getByRole("button", { name: "Editar Aluguel" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Reativar Aluguel" }),
    ).toBeTruthy();
  });

  it("labels income and nonessential recurring templates", () => {
    renderSheet({
      recurrences: [
        {
          ...activeRecurrence,
          id: "salary-id",
          kind: "INCOME",
          description: "Salário",
          essential: false,
          frequency: "UNKNOWN",
        },
        { ...endedRecurrence, essential: false },
      ],
    });

    expect(screen.getByText(/Entrada/)).toBeTruthy();
    expect(screen.getByText(/Periodicidade cadastrada/)).toBeTruthy();
    expect(screen.getByText(/Saída/).textContent).not.toContain("Essencial");
    expect(screen.getByText(/Encerrada/)).toBeTruthy();
  });

  it("shows loading, retryable error, and empty states", async () => {
    const retry = vi.fn();
    const { rerender, client } = renderSheet({ loading: true });
    expect(screen.getByRole("status").textContent).toContain("Carregando");

    rerender(
      <QueryClientProvider client={client}>
        <FinancialRecurrencesSheet
          open
          onOpenChange={() => {}}
          month="2026-10"
          data={{ recurrences: [] }}
          loading={false}
          error="Falha ao carregar."
          retry={retry}
          categories={[]}
          onSaved={() => {}}
          readOnly={false}
        />
      </QueryClientProvider>,
    );
    expect(screen.getByRole("alert").textContent).toContain(
      "Falha ao carregar.",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Tentar novamente" }),
    );
    expect(retry).toHaveBeenCalledOnce();

    rerender(
      <QueryClientProvider client={client}>
        <FinancialRecurrencesSheet
          open
          onOpenChange={() => {}}
          month="2026-10"
          data={{ recurrences: [] }}
          loading={false}
          error={null}
          retry={() => {}}
          categories={[]}
          onSaved={() => {}}
          readOnly={false}
        />
      </QueryClientProvider>,
    );
    expect(screen.getByText(/Nenhuma recorrência cadastrada/)).toBeTruthy();
  });

  it("edits an existing template using the established recurrence form", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    api.request.mockResolvedValue({});
    renderSheet({ onSaved });
    await user.click(screen.getByRole("button", { name: "Editar Aluguel" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Editar recorrência",
    });
    expect(dialog).toBeTruthy();
    expect(screen.getByLabelText("Descrição")).toHaveProperty(
      "value",
      "Aluguel",
    );
    await user.click(screen.getByRole("button", { name: "Salvar alterações" }));
    await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
    expect(api.request.mock.calls[0][0]).toBe("/api/financial-recurrences");
    expect(JSON.parse(api.request.mock.calls[0][1].body)).toMatchObject({
      id: "rent-id",
      description: "Aluguel",
      amount: 550,
    });
    expect(onSaved).toHaveBeenCalledOnce();
    expect(toast.success).toHaveBeenCalledWith("Recorrência atualizada.");
  });

  it("opens and consumes a requested recurrence edit", async () => {
    const onEditRecurrenceHandled = vi.fn();
    renderSheet({
      editRecurrenceId: activeRecurrence.id,
      onEditRecurrenceHandled,
    });

    expect(
      await screen.findByRole("dialog", { name: "Editar recorrência" }),
    ).toBeTruthy();
    await waitFor(() => expect(onEditRecurrenceHandled).toHaveBeenCalledOnce());
  });

  it("does not open or consume a recurrence edit when it is missing or read-only", () => {
    const onEditRecurrenceHandled = vi.fn();
    const { rerender, client } = renderSheet({
      editRecurrenceId: "missing-id",
      onEditRecurrenceHandled,
    });
    expect(
      screen.queryByRole("dialog", { name: "Editar recorrência" }),
    ).toBeNull();
    expect(onEditRecurrenceHandled).not.toHaveBeenCalled();

    rerender(
      <QueryClientProvider client={client}>
        <FinancialRecurrencesSheet
          open
          onOpenChange={() => {}}
          month="2026-10"
          data={{ recurrences: [activeRecurrence] }}
          loading={false}
          error={null}
          retry={() => {}}
          categories={[]}
          onSaved={() => {}}
          readOnly
          editRecurrenceId={activeRecurrence.id}
          onEditRecurrenceHandled={onEditRecurrenceHandled}
        />
      </QueryClientProvider>,
    );
    expect(
      screen.queryByRole("dialog", { name: "Editar recorrência" }),
    ).toBeNull();
    expect(onEditRecurrenceHandled).not.toHaveBeenCalled();
  });

  it("closes the edit form and cancels a pending recurrence removal", async () => {
    const user = userEvent.setup();
    renderSheet();

    await user.click(screen.getByRole("button", { name: "Editar Aluguel" }));
    await screen.findByRole("dialog", { name: "Editar recorrência" });
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Editar recorrência" }),
      ).toBeNull(),
    );

    await user.click(screen.getByRole("button", { name: "Excluir Aluguel" }));
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("confirms removal and preserves realized history when ending a template", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    api.request.mockResolvedValue({ action: "ended" });
    renderSheet({ onSaved });
    await user.click(screen.getByRole("button", { name: "Excluir Aluguel" }));
    expect(
      screen.getByRole("alertdialog", { name: "Excluir recorrência?" }),
    ).toBeTruthy();
    expect(
      screen.getByText(/histórico realizado, ele será encerrado/),
    ).toBeTruthy();
    await user.click(
      screen.getByRole("button", { name: "Excluir recorrência" }),
    );
    await waitFor(() =>
      expect(api.request).toHaveBeenCalledWith(
        "/api/financial-recurrences?id=rent-id",
        { method: "DELETE" },
        "Não foi possível remover a recorrência.",
      ),
    );
    expect(toast.success).toHaveBeenCalledWith(
      "Recorrência encerrada. O histórico foi mantido.",
    );
    expect(onSaved).toHaveBeenCalledOnce();
  });

  it("opens the removal confirmation from the template action", async () => {
    const user = userEvent.setup();
    renderSheet();

    await user.click(screen.getByRole("button", { name: "Excluir Aluguel" }));

    expect(
      screen.getByRole("alertdialog", { name: "Excluir recorrência?" }),
    ).toBeTruthy();
  });

  it("reports a failed removal without closing the manager or losing the template", async () => {
    const user = userEvent.setup();
    api.request.mockRejectedValue(new Error("Ação indisponível."));
    renderSheet();
    await user.click(screen.getByRole("button", { name: "Excluir Aluguel" }));
    await user.click(
      screen.getByRole("button", { name: "Excluir recorrência" }),
    );
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Ação indisponível."),
    );
    expect(screen.getByText("Aluguel")).toBeTruthy();
    expect(screen.getByRole("alertdialog")).toBeTruthy();
  });

  it("uses a safe fallback when removing a template fails without an Error", async () => {
    const user = userEvent.setup();
    api.request.mockRejectedValue("offline");
    renderSheet();
    await user.click(screen.getByRole("button", { name: "Excluir Aluguel" }));
    await user.click(
      screen.getByRole("button", { name: "Excluir recorrência" }),
    );

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Não foi possível remover a recorrência.",
      ),
    );
  });

  it("reactivates an ended template and refreshes recurrence data", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    api.request.mockResolvedValue({});
    const { client } = renderSheet({ recurrences: [endedRecurrence], onSaved });
    client.setQueryData(queryKeys.finances.recurrences("2026-10"), {});
    await user.click(screen.getByRole("button", { name: "Reativar Aluguel" }));
    await waitFor(() =>
      expect(api.request).toHaveBeenCalledWith(
        "/api/financial-recurrences",
        {
          method: "PATCH",
          body: JSON.stringify({ ...endedRecurrence, active: true }),
        },
        "Não foi possível reativar a recorrência.",
      ),
    );
    expect(toast.success).toHaveBeenCalledWith("Recorrência reativada.");
    expect(onSaved).toHaveBeenCalledOnce();
    expect(client.getQueryCache().getAll()).toHaveLength(1);
  });

  it("locks only the pending row and submits once even before the UI updates", async () => {
    const onSaved = vi.fn();
    let finishRent!: (value: object) => void;
    api.request
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishRent = resolve;
          }),
      )
      .mockResolvedValueOnce({});
    renderSheet({
      recurrences: [
        endedRecurrence,
        { ...endedRecurrence, id: "internet-id", description: "Internet" },
      ],
      onSaved,
    });
    const rent = screen.getByRole("button", { name: "Reativar Aluguel" });
    act(() => {
      fireEvent.click(rent);
      fireEvent.click(rent);
    });
    expect(api.request).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("button", { name: "Reativando Aluguel" }),
    ).toHaveProperty("disabled", true);
    expect(
      screen.getByRole("button", { name: "Excluir Aluguel" }),
    ).toHaveProperty("disabled", true);

    await userEvent.click(
      screen.getByRole("button", { name: "Reativar Internet" }),
    );
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(api.request).toHaveBeenCalledTimes(2);
    expect(JSON.parse(api.request.mock.calls[1][1].body).id).toBe(
      "internet-id",
    );
    expect(
      screen.getByRole("button", { name: "Reativando Aluguel" }),
    ).toHaveProperty("disabled", true);

    await act(async () => finishRent({}));
    expect(onSaved).toHaveBeenCalledTimes(2);
    expect(toast.success).toHaveBeenCalledTimes(2);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("keeps the ended row retryable after a failed activation", async () => {
    const onSaved = vi.fn();
    api.request
      .mockRejectedValueOnce(new Error("Sem conexão."))
      .mockResolvedValueOnce({});
    renderSheet({ recurrences: [endedRecurrence], onSaved });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Reativar Aluguel" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledOnce());
    expect(onSaved).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByText(/Encerrada/)).toBeTruthy();

    const retry = screen.getByRole("button", { name: "Reativar Aluguel" });
    expect(retry).toHaveProperty("disabled", false);
    await user.click(retry);
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(api.request).toHaveBeenCalledTimes(2);
    expect(toast.success).toHaveBeenCalledOnce();
  });

  it("allows removing an ended recurrence template", async () => {
    const user = userEvent.setup();
    api.request.mockResolvedValue({ action: "deleted" });
    renderSheet({ recurrences: [endedRecurrence] });

    await user.click(screen.getByRole("button", { name: "Excluir Aluguel" }));
    await user.click(
      screen.getByRole("button", { name: "Excluir recorrência" }),
    );

    await waitFor(() =>
      expect(api.request).toHaveBeenCalledWith(
        "/api/financial-recurrences?id=ended-id",
        { method: "DELETE" },
        "Não foi possível remover a recorrência.",
      ),
    );
  });

  it("uses a safe fallback when reactivating a template fails without an error", async () => {
    const user = userEvent.setup();
    api.request.mockRejectedValue("offline");
    renderSheet({ recurrences: [endedRecurrence] });

    await user.click(screen.getByRole("button", { name: "Reativar Aluguel" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Não foi possível reativar a recorrência.",
      ),
    );
  });

  it("shows the API error when reactivating a template fails", async () => {
    const user = userEvent.setup();
    api.request.mockRejectedValue(new Error("Falha ao reativar."));
    renderSheet({ recurrences: [endedRecurrence] });

    await user.click(screen.getByRole("button", { name: "Reativar Aluguel" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Falha ao reativar."),
    );
  });

  it("clears pending state when the manager closes", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    renderSheet({ onOpenChange });

    await user.click(screen.getByRole("button", { name: "Close" }));

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it("hides edit and removal controls in read-only mode", () => {
    renderSheet({ readOnly: true });
    expect(screen.queryByRole("button", { name: "Editar Aluguel" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Excluir Aluguel" }),
    ).toBeNull();
  });
});

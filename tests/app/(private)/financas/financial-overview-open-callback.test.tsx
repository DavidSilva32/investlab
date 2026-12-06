// @vitest-environment jsdom
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/lib/api-client", () => ({
  ApiError: class ApiError extends Error {
    constructor(message: string) {
      super(message);
      this.name = "ApiError";
    }
  },
  apiRequest: (url: string, ...args: unknown[]) => api.request(url, ...args),
}));
vi.mock("@/components/app-shell", () => ({
  useAdminSupportView: () => false,
  useShellAuthenticatedUserId: () => undefined,
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("mes=2026-10"),
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock("@/app/(private)/financas/_components/financial-entry-dialog", () => ({
  FinancialEntryDialog: ({
    open,
    onOpenChange,
    entry,
  }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    entry: { description: string } | null;
  }) =>
    open ? (
      <div
        role="dialog"
        aria-label={entry ? "Editar lançamento" : "Novo lançamento"}
      >
        <span>{entry?.description ?? "Novo lançamento"}</span>
        <button onClick={() => onOpenChange(true)}>
          Notificar diálogo aberto
        </button>
        <button onClick={() => onOpenChange(false)}>Fechar lançamento</button>
      </div>
    ) : null,
}));

vi.mock(
  "@/app/(private)/financas/_components/financial-recurrences-sheet",
  () => ({
    FinancialRecurrencesSheet: ({
      open,
      onOpenChange,
      editRecurrenceId,
      onEditRecurrenceHandled,
      onSaved,
    }: {
      open: boolean;
      onOpenChange: (open: boolean) => void;
      editRecurrenceId?: string | null;
      onEditRecurrenceHandled?: () => void;
      onSaved?: () => void;
    }) =>
      open ? (
        <div role="dialog" aria-label="Editar recorrência">
          <input aria-label="Descrição" value="Aluguel" readOnly />
          <span>{editRecurrenceId ?? "no-pending-edit"}</span>
          <button onClick={() => onOpenChange(true)}>
            Confirmar abertura da recorrência
          </button>
          <button onClick={onEditRecurrenceHandled}>
            Consumir pedido de edição
          </button>
          <button onClick={onSaved}>Salvar recorrência</button>
        </div>
      ) : null,
  }),
);

vi.mock(
  "@/app/(private)/financas/_components/financial-category-budgets",
  () => ({
    FinancialCategoryBudgets: () => null,
  }),
);

vi.mock("@/app/(private)/_components/dashboard-bills-card", () => ({
  DashboardBillsCard: () => <h2>Contas a pagar</h2>,
}));

import { FinancialOverview } from "@/app/(private)/financas/_components/financial-overview";

const categoryId = "24e0fa40-0563-4e4e-a52e-64fab0e6f79f";
const overview = {
  summary: {
    expectedIncome: null,
    realizedIncome: null,
    expectedExpenses: null,
    realizedExpenses: null,
    expectedBalance: null,
    recordedBalance: null,
    undatedRecurringRealizations: 0,
    completeness: "no_data" as const,
  },
  entries: [
    {
      id: "entry-1",
      kind: "EXPENSE" as const,
      description: "Aluguel",
      categoryId,
      categoryName: "Moradia",
      expectedAmount: "550.00",
      expectedDate: "2026-10-10",
      actualAmount: null,
      actualDate: null,
    },
  ],
  history: {
    months: [],
    completeness: "recorded_only" as const,
    explanation: "Sem registros no período.",
  },
  categories: [
    { id: categoryId, kind: "EXPENSE" as const, name: "Moradia", active: true },
  ],
};

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/financas");
  vi.clearAllMocks();
});

beforeEach(() => {
  api.request.mockImplementation((url: string) => {
    if (url.startsWith("/api/finance-overview"))
      return Promise.resolve(overview);
    return Promise.resolve({ recurrences: [], recurrenceOccurrences: [] });
  });
});

describe("FinancialOverview controlled entry dialog callback", () => {
  it("keeps the selected entry open on an open notification and clears it on close", async () => {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <FinancialOverview />
      </QueryClientProvider>,
    );

    await user.click(
      await screen.findByRole("button", { name: "Ações para Aluguel" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: /Editar/ }));
    const editDialog = await screen.findByRole("dialog", {
      name: "Editar lançamento",
    });
    expect(within(editDialog).getByText("Aluguel")).toBeTruthy();

    await user.click(
      screen.getByRole("button", { name: "Notificar diálogo aberto" }),
    );
    const stillEditing = screen.getByRole("dialog", {
      name: "Editar lançamento",
    });
    expect(within(stillEditing).getByText("Aluguel")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Fechar lançamento" }));
    expect(
      screen.queryByRole("dialog", { name: "Editar lançamento" }),
    ).toBeNull();
    await user.click(screen.getAllByRole("button", { name: "Lançamento" })[0]);
    expect(
      await screen.findByRole("dialog", { name: "Novo lançamento" }),
    ).toBeTruthy();
  });

  it.each([
    ["2026-10-22", false],
    ["2026-11-05", true],
    [null, false],
  ])(
    "offers the server-confirmed payment month only on success for another month (%s)",
    async (actualDate, hasDestination) => {
      const user = userEvent.setup();
      const fallback = api.request.getMockImplementation()!;
      api.request.mockImplementation((url: string, options?: RequestInit) => {
        if (url === "/api/financial-entries" && options?.method === "PATCH") {
          return actualDate
            ? Promise.resolve({ id: "entry-1", actualDate })
            : Promise.reject(new Error("Pagamento recusado."));
        }
        return fallback(url, options);
      });
      render(
        <QueryClientProvider client={new QueryClient()}>
          <FinancialOverview />
        </QueryClientProvider>,
      );
      await user.click(
        await screen.findByRole("button", { name: "Ações para Aluguel" }),
      );
      await user.click(
        await screen.findByRole("menuitem", { name: "Registrar realizado" }),
      );
      await user.click(
        screen.getByRole("button", { name: "Salvar realização" }),
      );
      if (!actualDate) {
        await waitFor(() =>
          expect(
            api.request.mock.calls.some(
              ([url]) => url === "/api/financial-entries",
            ),
          ).toBe(true),
        );
        expect(
          screen.getByRole("dialog", { name: "Registrar realização" }),
        ).toBeTruthy();
      } else {
        await waitFor(() =>
          expect(
            screen.queryByRole("dialog", { name: "Registrar realização" }),
          ).toBeNull(),
        );
      }
      expect(new URLSearchParams(window.location.search).has("mes")).toBe(
        false,
      );
      if (!hasDestination) {
        expect(
          screen.queryByRole("button", { name: "Ver lançamento" }),
        ).toBeNull();
        return;
      }
      expect(
        screen.getByText("Lançamento salvo em novembro de 2026."),
      ).toBeTruthy();
      await user.click(screen.getByRole("button", { name: "Ver lançamento" }));
      expect(new URLSearchParams(window.location.search).get("mes")).toBe(
        "2026-11",
      );
      expect(
        new URLSearchParams(window.location.search).get("lancamento"),
      ).toBe("entry-1");
    },
  );

  it("keeps the pending recurrence request when the sheet confirms it is open", async () => {
    const user = userEvent.setup();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <FinancialOverview />
      </QueryClientProvider>,
    );

    await user.click(
      await screen.findByRole("button", { name: "Recorrências" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Editar recorrência",
    });
    await user.click(
      within(dialog).getByRole("button", {
        name: "Confirmar abertura da recorrência",
      }),
    );
    expect(dialog).toBeTruthy();
  });

  it("refreshes finance data after a recurrence is saved", async () => {
    const user = userEvent.setup();
    let overviewReads = 0;
    api.request.mockImplementation((url: string) => {
      if (url.startsWith("/api/finance-overview")) overviewReads += 1;
      return Promise.resolve(
        url.startsWith("/api/finance-overview")
          ? overview
          : { recurrences: [], recurrenceOccurrences: [] },
      );
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <FinancialOverview />
      </QueryClientProvider>,
    );

    await user.click(
      await screen.findByRole("button", { name: "Recorrências" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Salvar recorrência" }),
    );

    await waitFor(() => expect(overviewReads).toBeGreaterThan(1));
  });
});

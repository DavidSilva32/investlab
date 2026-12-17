// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FinancialAccountReconciliation } from "@/app/(private)/financas/_components/financial-account-reconciliation";
import { afterEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/lib/api-client", async (original) => ({
  ...(await original<typeof import("@/lib/api-client")>()),
  apiRequest: mocks.api,
}));
afterEach(() => {
  cleanup();
  mocks.api.mockReset();
});
describe("review recorded balance", () => {
  it("keeps the form read-only in intent, compares zeros, and lists only the active account and period", async () => {
    const user = userEvent.setup();
    render(
      <FinancialAccountReconciliation
        month="2026-11"
        entries={[
          {
            id: "1",
            description: "Pix para mim",
            accountAlias: "Inter",
            actualDate: "2026-11-10",
            actualAmount: "10.00",
            kind: "EXPENSE",
          },
          {
            id: "2",
            description: "Crédito no outro banco",
            accountAlias: "Outro",
            actualDate: "2026-11-10",
            actualAmount: "10.00",
            kind: "INCOME",
          },
          {
            id: "3",
            description: "Estorno no Inter",
            accountAlias: "Inter",
            actualDate: "2026-11-10",
            actualAmount: "10.00",
            kind: "INCOME",
          },
        ]}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: "Conferir saldo do extrato" }),
    );
    expect(screen.getByText(/Escolha a conta/)).toBeTruthy();
    await user.selectOptions(screen.getByLabelText("Conta"), "inter");
    await user.type(
      screen.getByLabelText("Saldo inicial do extrato (R$)"),
      "0",
    );
    await user.type(screen.getByLabelText("Saldo final do extrato (R$)"), "0");
    expect(screen.getByRole("status").textContent).toContain(
      "Os valores batem",
    );
    const status = screen.getByRole("status");
    const limit = screen.getByText(/não comprova que todos os movimentos/);
    expect(status.getAttribute("aria-describedby")).toBe(limit.id);
    await user.click(
      screen.getByRole("button", { name: "Ver lançamentos da conta" }),
    );
    const rows = screen.getByRole("list", {
      name: "Lançamentos realizados no intervalo da conta",
    });
    expect(within(rows).getAllByRole("listitem")).toHaveLength(2);
    expect(within(rows).queryByText("Crédito no outro banco")).toBeNull();
    await user.click(
      screen.getByRole("button", { name: "Ocultar lançamentos" }),
    );
    expect(screen.queryByRole("list")).toBeNull();
    fireEvent.change(screen.getByLabelText("Saldo final do extrato (R$)"), {
      target: { value: "0,01" },
    });
    expect(screen.getByText(/^\+R\$\s*0,01$/)).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain(
      "Os valores não batem",
    );
    fireEvent.change(screen.getByLabelText("Data inicial"), {
      target: { value: "2026-11-11" },
    });
    fireEvent.change(screen.getByLabelText("Data final"), {
      target: { value: "2026-11-11" },
    });
    await user.click(
      screen.getByRole("button", { name: "Ver lançamentos da conta" }),
    );
    await waitFor(() =>
      expect(
        screen.getByText(/Nenhum lançamento realizado para essa conta/),
      ).toBeTruthy(),
    );
    expect(mocks.api).not.toHaveBeenCalled();
  });

  it("does not invent a bank account in a month without identified movements", async () => {
    render(<FinancialAccountReconciliation month="2026-11" entries={[]} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Conferir saldo do extrato" }),
    );
    expect(screen.getByText(/Nenhuma conta identificada/)).toBeTruthy();
  });
});

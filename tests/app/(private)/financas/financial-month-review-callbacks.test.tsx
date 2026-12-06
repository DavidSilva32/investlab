// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { FinancialMonthReviewConfirmation } from "@/app/(private)/financas/_components/financial-month-review-confirmation";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const month = "2026-11";
const ownerScope = "synthetic-owner";
const selectedAccount = "Conta fictícia";

it("an account-less query is disabled automatically and a manual cache fetch does not send an account", async () => {
  const request = vi
    .fn()
    .mockResolvedValue(Response.json({ status: "blocked" }));
  vi.stubGlobal("fetch", request);
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <FinancialMonthReviewConfirmation
        month={month}
        ownerScope={ownerScope}
        monthInProgress={false}
        proof={null}
        onBankImport={vi.fn()}
      />
    </QueryClientProvider>,
  );
  expect(screen.getByText(/Escolha uma conta bancária acima/)).toBeTruthy();
  expect(request).not.toHaveBeenCalled();
  const query = client.getQueryCache().getAll()[0];
  await act(() => query.fetch());
  expect(request).toHaveBeenCalledExactlyOnceWith(
    "/api/finance-review?month=2026-11",
    expect.any(Object),
  );
});

it("does not hand a late success to a cleared account or resend the consumed upload", async () => {
  let resolveUpload!: (response: Response) => void;
  const request = vi.fn(async (_path: string, init?: RequestInit) =>
    init?.method === "POST"
      ? new Promise<Response>((resolve) => {
          resolveUpload = resolve;
        })
      : Response.json({ status: "ready", account: selectedAccount }),
  );
  vi.stubGlobal("fetch", request);
  const client = new QueryClient();
  const onFirstConfirmed = vi.fn();
  const node = (account?: string) => (
    <QueryClientProvider client={client}>
      <FinancialMonthReviewConfirmation
        month={month}
        ownerScope={ownerScope}
        monthInProgress={false}
        selectedAccount={account}
        onBankImport={vi.fn()}
        onFirstConfirmed={onFirstConfirmed}
        proof={{
          account: selectedAccount,
          openingBalance: "100",
          closingBalance: "80",
        }}
      />
    </QueryClientProvider>
  );
  const ui = render(node(selectedAccount));
  const button = await screen.findByRole("button", {
    name: "Marcar mês como conferido",
  });
  const user = userEvent.setup();
  await user.upload(
    screen.getByLabelText("Extrato original da conta"),
    new File(["fixture"], "sample.csv"),
  );
  await user.click(button);
  await waitFor(() =>
    expect(
      request.mock.calls.filter(([, init]) => init?.method === "POST"),
    ).toHaveLength(1),
  );
  const original = client.getMutationCache().getAll()[0];
  ui.rerender(node());
  expect(screen.getByText(/Escolha uma conta bancária acima/)).toBeTruthy();
  resolveUpload(Response.json({ status: "confirmed" }));
  await waitFor(() => expect(original.state.status).toBe("success"));
  expect(onFirstConfirmed).not.toHaveBeenCalled();
  await act(async () => {
    // A mutation replay does not retain the original File after its first execution.
    await expect(original.execute(undefined)).rejects.toThrow(
      "Extrato não selecionado",
    );
  });
  expect(
    request.mock.calls.filter(([, init]) => init?.method === "POST"),
  ).toHaveLength(1);
});

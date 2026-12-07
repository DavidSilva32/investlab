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
import { FinancialAccountReconciliation } from "@/app/(private)/financas/_components/financial-account-reconciliation";
import { QueryClientWrapper } from "../../../utils/query-client-wrapper";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ready = () =>
  Response.json({ status: "ready", account: "Inter principal" });
const entries = ["Inter principal", "Conta outra"].map((accountAlias, id) => ({
  accountAlias,
  id: String(id),
  description: "Entrada fictícia",
  kind: "INCOME" as const,
  actualDate: "2026-11-15",
  actualAmount: "120.00",
}));
function fixture(monthInProgress = false) {
  const onBankImport = vi.fn();
  const onFirstConfirmed = vi.fn();
  render(
    <FinancialAccountReconciliation
      month="2026-11"
      entries={entries}
      confirmation={{
        ownerScope: "synthetic",
        monthInProgress,
        onBankImport,
        onFirstConfirmed,
      }}
    />,
    { wrapper: QueryClientWrapper },
  );
  return { onBankImport, onFirstConfirmed };
}
async function open(account: string | null = "inter principal") {
  await userEvent.click(
    screen.getByRole("button", { name: "Conferir saldo do extrato" }),
  );
  if (account)
    await userEvent.selectOptions(screen.getByLabelText("Conta"), account);
}
function fillBalances() {
  fireEvent.change(screen.getByLabelText("Saldo inicial do extrato (R$)"), {
    target: { value: "1.000,00" },
  });
  fireEvent.change(screen.getByLabelText("Saldo final do extrato (R$)"), {
    target: { value: "1.120,00" },
  });
}

async function attachStatement() {
  await userEvent.upload(
    screen.getByLabelText("Extrato original da conta"),
    new File(["saque fictício"], "extrato.csv", { type: "text/csv" }),
  );
}

it("never checks the month before opening and never confirms a month in progress", async () => {
  const network = vi.fn();
  vi.stubGlobal("fetch", network);
  fixture(true);
  expect(network).not.toHaveBeenCalled();
  await open();
  expect(screen.getByText(/depois que ele terminar/)).toBeTruthy();
  expect(network).not.toHaveBeenCalled();
});

it("isolates eligibility, original file and balances to the selected account", async () => {
  const network = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST")
      return Response.json({ status: "confirmed", account: "Inter principal" });
    const selected = new URL(url, "http://localhost").searchParams.get(
      "account",
    );
    return Response.json({ status: "ready", account: selected });
  });
  vi.stubGlobal("fetch", network);
  const { onFirstConfirmed } = fixture();
  await open(null);
  expect(network).not.toHaveBeenCalled();
  const select = screen.getByLabelText("Conta");
  await userEvent.selectOptions(select, "conta outra");
  await screen.findByLabelText("Extrato original da conta");
  fillBalances();
  await attachStatement();
  await userEvent.selectOptions(select, "inter principal");
  const mark = (await screen.findByRole("button", {
    name: "Marcar mês como conferido",
  })) as HTMLButtonElement;
  expect(network.mock.calls[1]?.[0]).toBe(
    "/api/finance-review?month=2026-11&account=Inter+principal",
  );
  expect(mark.disabled).toBe(true);
  expect(
    (screen.getByLabelText("Saldo inicial do extrato (R$)") as HTMLInputElement)
      .value,
  ).toBe("");
  await attachStatement();
  fillBalances();
  const start = screen.getByLabelText("Data inicial");
  fireEvent.change(start, { target: { value: "2026-11-02" } });
  expect(mark.disabled).toBe(true);
  fireEvent.change(start, { target: { value: "2026-11-01" } });
  fireEvent.change(screen.getByLabelText("Saldo final do extrato (R$)"), {
    target: { value: "1.121,00" },
  });
  expect(mark.disabled).toBe(true);
  fillBalances();
  await userEvent.click(mark);
  await screen.findByText("Mês conferido nesta conta: Inter principal");
  const sent = network.mock.calls.find(([, init]) => init?.method === "POST");
  expect((sent?.[1]?.body as FormData).get("account")).toBe("Inter principal");
  expect(onFirstConfirmed).toHaveBeenCalledWith("Inter principal");
});

it("explains missing proof and opens only the existing Inter import callback", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      Response.json({
        status: "blocked",
        reason: "O extrato do Inter não cobre o mês todo.",
      }),
    ),
  );
  const { onBankImport, onFirstConfirmed } = fixture();
  await open();
  await screen.findByText("O extrato do Inter não cobre o mês todo.");
  expect(
    screen.queryByRole("button", { name: "Marcar mês como conferido" }),
  ).toBeNull();
  await userEvent.click(
    screen.getByRole("button", { name: "Importar extrato do Inter" }),
  );
  expect(onBankImport).toHaveBeenCalledTimes(1);
  expect(onFirstConfirmed).not.toHaveBeenCalled();
});

it("shows server mismatch without awarding, and keeps valid input available for retry", async () => {
  const network = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === "POST")
      return Response.json(
        { status: "blocked", reason: "Faltam lançamentos para o saldo bater." },
        { status: 409 },
      );
    return ready();
  });
  vi.stubGlobal("fetch", network);
  const { onFirstConfirmed } = fixture();
  await open();
  const mark = (await screen.findByRole("button", {
    name: "Marcar mês como conferido",
  })) as HTMLButtonElement;
  fireEvent.change(screen.getByLabelText("Conta"), {
    target: { value: "inter principal" },
  });
  fillBalances();
  await attachStatement();
  await userEvent.click(mark);
  await screen.findByText("Faltam lançamentos para o saldo bater.");
  await waitFor(() => expect(mark.disabled).toBe(false));
  expect(onFirstConfirmed).not.toHaveBeenCalled();
});

it("retries a failed eligibility lookup without submitting and handles already confirmed", async () => {
  const network = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(Response.json({ status: "confirmed" }));
  vi.stubGlobal("fetch", network);
  const { onFirstConfirmed } = fixture();
  await open();
  await screen.findByText(/Não foi possível verificar/);
  await userEvent.click(
    screen.getByRole("button", { name: "Tentar novamente" }),
  );
  await screen.findByText("Mês conferido nesta conta.");
  expect(network.mock.calls.every(([, init]) => !init?.method)).toBe(true);
  expect(onFirstConfirmed).not.toHaveBeenCalled();
});

it("does not issue duplicate POSTs while confirmation is in flight", async () => {
  let reply!: (response: Response) => void;
  const network = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === "POST")
      return new Promise<Response>((resolve) => {
        reply = resolve;
      });
    return ready();
  });
  vi.stubGlobal("fetch", network);
  const { onFirstConfirmed } = fixture();
  await open();
  const mark = await screen.findByRole("button", {
    name: "Marcar mês como conferido",
  });
  fireEvent.change(screen.getByLabelText("Conta"), {
    target: { value: "inter principal" },
  });
  fillBalances();
  await attachStatement();
  fireEvent.click(mark);
  fireEvent.click(mark);
  await waitFor(() =>
    expect(
      network.mock.calls.filter(([, init]) => init?.method === "POST"),
    ).toHaveLength(1),
  );
  reply(ready());
  await screen.findByText(/Não foi possível confirmar agora/);
  expect(onFirstConfirmed).not.toHaveBeenCalled();
});

it("keeps a full reconciliation read-only until a valid original file is attached", async () => {
  const network = vi.fn().mockResolvedValue(ready());
  vi.stubGlobal("fetch", network);
  fixture();
  await open();
  const mark = (await screen.findByRole("button", {
    name: "Marcar mês como conferido",
  })) as HTMLButtonElement;
  fireEvent.change(screen.getByLabelText("Conta"), {
    target: { value: "inter principal" },
  });
  fillBalances();
  expect(mark.disabled).toBe(true);
  const input = screen.getByLabelText("Extrato original da conta");
  const chooser = userEvent.setup({ applyAccept: false });
  for (const file of [
    new File(["not a statement"], "attachment.txt"),
    new File([], "empty.csv"),
    new File([new Uint8Array(4 * 1024 * 1024 + 1)], "too-large.xlsx"),
  ]) {
    await chooser.upload(input, file);
    expect(screen.getByRole("alert").textContent).toContain(
      "extrato não vazio",
    );
    expect(mark.disabled).toBe(true);
  }
  const panel = screen.getByRole("region", {
    name: "Conferência do mês nesta conta",
  });
  expect(panel.getAttribute("data-achievement-blocker")).toBeNull();
  await attachStatement();
  expect(mark.disabled).toBe(false);
  expect(panel.getAttribute("data-achievement-blocker")).toBe("true");
  await chooser.upload(input, []);
  expect(panel.getAttribute("data-achievement-blocker")).toBeNull();
  expect(mark.disabled).toBe(true);
  expect(network).toHaveBeenCalledTimes(1);
});

it("never uploads a stale file if the native chooser no longer holds it", async () => {
  const network = vi.fn().mockResolvedValue(ready());
  vi.stubGlobal("fetch", network);
  fixture();
  await open();
  const mark = (await screen.findByRole("button", {
    name: "Marcar mês como conferido",
  })) as HTMLButtonElement;
  fireEvent.change(screen.getByLabelText("Conta"), {
    target: { value: "inter principal" },
  });
  fillBalances();
  await attachStatement();
  expect(mark.disabled).toBe(false);
  (
    screen.getByLabelText("Extrato original da conta") as HTMLInputElement
  ).value = "";
  await userEvent.click(mark);
  expect(mark.disabled).toBe(true);
  expect(network).toHaveBeenCalledTimes(1);
});

it("handles a missing explanation without inferring complete coverage", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(Response.json({ status: "blocked" })),
  );
  fixture();
  await open();
  await screen.findByText(/ainda não foi confirmado/);
  expect(
    screen.queryByRole("button", { name: "Marcar mês como conferido" }),
  ).toBeNull();
});

it("does not let an unexpected eligibility payload become a confirmation", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(Response.json({ status: "unrecognized" })),
  );
  fixture();
  await open();
  await screen.findByText(/Não foi possível verificar/);
  expect(
    screen.queryByRole("button", { name: "Marcar mês como conferido" }),
  ).toBeNull();
});

it("keeps the blocked POST recoverable when the server returns no reason", async () => {
  const network = vi.fn(async (_url: string, init?: RequestInit) =>
    init?.method === "POST" ? Response.json({ status: "blocked" }) : ready(),
  );
  vi.stubGlobal("fetch", network);
  const { onBankImport } = fixture();
  await open();
  const mark = await screen.findByRole("button", {
    name: "Marcar mês como conferido",
  });
  fireEvent.change(screen.getByLabelText("Conta"), {
    target: { value: "inter principal" },
  });
  fillBalances();
  await attachStatement();
  await userEvent.click(mark);
  await screen.findByText(/Não foi possível comprovar/);
  await userEvent.click(
    screen.getByRole("button", { name: "Importar extrato do Inter" }),
  );
  expect(onBankImport).toHaveBeenCalledTimes(1);
});

it("lets the user provide proof for the chosen account when several candidates exist", async () => {
  const network = vi.fn(async (_url: string, init?: RequestInit) =>
    init?.method === "POST"
      ? Response.json({ status: "confirmed", account: "Conta outra" })
      : Response.json({ status: "ready" }),
  );
  vi.stubGlobal("fetch", network);
  fixture();
  await open("conta outra");
  const mark = (await screen.findByRole("button", {
    name: "Marcar mês como conferido",
  })) as HTMLButtonElement;
  fillBalances();
  await attachStatement();
  expect(mark.disabled).toBe(false);
  await userEvent.click(mark);
  await screen.findByText("Mês conferido nesta conta: Conta outra");
  expect((network.mock.calls[1]?.[1]?.body as FormData).get("account")).toBe(
    "Conta outra",
  );
});

it("reuses only the visibly selected account's recent import and forwards the same file on confirmation", async () => {
  const original = new File(["synthetic original"], "original.csv", {
    type: "text/csv",
  });
  const network = vi.fn(async (_url: string, init?: RequestInit) =>
    init?.method === "POST"
      ? Response.json({ status: "confirmed" })
      : Response.json({ status: "ready" }),
  );
  vi.stubGlobal("fetch", network);
  const discard = vi.fn();
  render(
    <FinancialAccountReconciliation
      month="2026-11"
      entries={entries}
      confirmation={{
        ownerScope: "synthetic",
        monthInProgress: false,
        onBankImport: vi.fn(),
        onDiscardImportedStatement: discard,
        importedStatement: {
          account: "Inter principal",
          month: "2026-11",
          file: original,
          expiresAt: Date.now() + 5000,
        },
      }}
    />,
    { wrapper: QueryClientWrapper },
  );
  await open("conta outra");
  await screen.findByLabelText("Extrato original da conta");
  fillBalances();
  const account = screen.getByLabelText("Conta");
  await userEvent.selectOptions(account, "inter principal");
  await screen.findByText(/recém-importado.*sem nova importação/);
  expect(screen.queryByLabelText("Extrato original da conta")).toBeNull();
  fillBalances();
  await userEvent.click(
    screen.getByRole("button", { name: "Marcar mês como conferido" }),
  );
  await screen.findByText("Mês conferido nesta conta.");
  const sent = network.mock.calls.find(([, init]) => init?.method === "POST");
  expect((sent?.[1]?.body as FormData).get("statement")).toBe(original);
});

it("lets users replace a retained original with a different manually chosen file", async () => {
  const original = new File(["original"], "original.csv");
  const replacement = new File(["replacement"], "replacement.xlsx");
  const network = vi.fn(async (_url: string, init?: RequestInit) =>
    init?.method === "POST" ? Response.json({ status: "confirmed" }) : ready(),
  );
  vi.stubGlobal("fetch", network);
  const view = (imported: typeof original | null) => (
    <FinancialAccountReconciliation
      month="2026-11"
      entries={entries}
      confirmation={{
        ownerScope: "synthetic",
        monthInProgress: false,
        onBankImport: vi.fn(),
        importedStatement: imported
          ? {
              file: imported,
              account: "Inter principal",
              month: "2026-11",
              expiresAt: Date.now() + 5000,
            }
          : null,
        onDiscardImportedStatement: () => rendered.rerender(view(null)),
      }}
    />
  );
  const rendered = render(view(original), { wrapper: QueryClientWrapper });
  await open();
  await screen.findByRole("button", { name: "Marcar mês como conferido" });
  fireEvent.change(screen.getByLabelText("Conta"), {
    target: { value: "inter principal" },
  });
  fillBalances();
  await userEvent.click(
    screen.getByRole("button", { name: "Usar outro arquivo" }),
  );
  await userEvent.upload(
    await screen.findByLabelText("Extrato original da conta"),
    replacement,
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Marcar mês como conferido" }),
  );
  await screen.findByText("Mês conferido nesta conta.");
  expect((network.mock.calls[1][1]?.body as FormData).get("statement")).toBe(
    replacement,
  );
});

it("never submits an expired retained file and clears it on early collapse", async () => {
  const network = vi.fn().mockResolvedValue(ready());
  vi.stubGlobal("fetch", network);
  const discard = vi.fn();
  render(
    <FinancialAccountReconciliation
      month="2026-11"
      entries={entries}
      confirmation={{
        ownerScope: "synthetic",
        monthInProgress: false,
        onBankImport: vi.fn(),
        onDiscardImportedStatement: discard,
        importedStatement: {
          account: "Inter principal",
          month: "2026-11",
          file: new File(["there"], "original.csv"),
          expiresAt: Date.now() - 1,
        },
      }}
    />,
    { wrapper: QueryClientWrapper },
  );
  await open();
  const mark = await screen.findByRole("button", {
    name: "Marcar mês como conferido",
  });
  fireEvent.change(screen.getByLabelText("Conta"), {
    target: { value: "inter principal" },
  });
  fillBalances();
  await userEvent.click(mark);
  expect(network).toHaveBeenCalledTimes(1);
  expect(discard).toHaveBeenCalledTimes(1);
  await userEvent.click(
    screen.getByRole("button", { name: "Conferir saldo do extrato" }),
  );
  expect(discard).toHaveBeenCalledTimes(2);
});

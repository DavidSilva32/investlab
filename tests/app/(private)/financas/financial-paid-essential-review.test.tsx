// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { ShellUserProvider } from "@/components/app-shell";
import { FinancialPaidEssentialReview } from "@/app/(private)/financas/_components/financial-paid-essential-review";
import { QueryClientWrapper } from "../../../utils/query-client-wrapper";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function renderReview() {
  render(
    <ShellUserProvider
      user={{
        id: "synthetic-owner",
        name: "Pessoa fictícia",
        email: "a@example.test",
        role: "USER",
      }}
    >
      <FinancialPaidEssentialReview
        month="2026-11"
        expenses={[]}
        realizedEntries={[]}
        pendingReconciliation={false}
      />
    </ShellUserProvider>,
    { wrapper: QueryClientWrapper },
  );
}
async function chooseClassification(
  user: ReturnType<typeof userEvent.setup>,
  control: HTMLElement,
  label: string,
) {
  await user.click(control);
  await user.click(await screen.findByRole("option", { name: label }));
}

const row = {
  entryId: "one",
  description: "Mercado fictício",
  paidOn: "2026-11-15",
  netPaidCents: "3500",
};
const base = {
  month: "2026-11",
  status: "reviewable" as const,
  revision: "a".repeat(64),
  rows: [row],
  choices: [],
  confirmed: false,
};
it("requests coverage only inside the panel and persists each exact classification on explicit click", async () => {
  const choices = [{ entryId: "one", classification: "essential" }];
  const req = vi.fn(async (_input: string, init?: RequestInit) =>
    Response.json(
      init?.method === "POST" ? { ...base, choices, confirmed: true } : base,
    ),
  );
  vi.stubGlobal("fetch", req);
  renderReview();
  expect(req).not.toHaveBeenCalled();
  await userEvent.click(
    screen.getByRole("button", { name: "Revisar despesas essenciais pagas" }),
  );
  const confirm = await screen.findByRole("button", {
    name: "Confirmar classificação das despesas",
  });
  expect(confirm).toHaveProperty("disabled", true);
  await chooseClassification(
    userEvent.setup(),
    screen.getByRole("combobox", { name: /Mercado fictício/ }),
    "Essencial",
  );
  expect(req).toHaveBeenCalledTimes(1);
  await userEvent.click(confirm);
  await screen.findByText(/Classificação confirmada/);
  expect(req.mock.calls[1][0]).toBe("/api/finance-review/paid-essentials");
  expect(JSON.parse(String(req.mock.calls[1][1]?.body))).toEqual({
    month: base.month,
    revision: base.revision,
    choices,
  });
  expect(req.mock.calls[1][1]?.headers).toMatchObject({
    "x-finance-expected-owner": "synthetic-owner",
  });
  expect(confirm).toHaveProperty("disabled", true);
});
it("when the server cannot prove coverage, shows a clearly unconfirmed preview without saving", async () => {
  const req = vi.fn().mockResolvedValue(
    Response.json({
      month: "2026-11",
      status: "blocked",
      reason: "Falta conferir esta conta.",
    }),
  );
  vi.stubGlobal("fetch", req);
  renderReview();
  await userEvent.click(
    screen.getByRole("button", { name: "Revisar despesas essenciais pagas" }),
  );
  await screen.findByText("Falta conferir esta conta.");
  expect(screen.getByText("As marcações não são salvas.")).toBeTruthy();
  expect(
    screen.queryByRole("button", {
      name: "Confirmar classificação das despesas",
    }),
  ).toBeNull();
});

it("restores confirmed choices, undoes a draft, and guards a pending save", async () => {
  let rejectSave!: (response: Response) => void;
  const request = vi.fn(async (_input: string, init?: RequestInit) =>
    init?.method === "POST"
      ? new Promise<Response>((resolve) => {
          rejectSave = resolve;
        })
      : Response.json({
          ...base,
          confirmed: true,
          choices: [{ entryId: "one", classification: "essential" }],
        }),
  );
  vi.stubGlobal("fetch", request);
  renderReview();
  const user = userEvent.setup();
  await user.click(
    screen.getByRole("button", { name: "Revisar despesas essenciais pagas" }),
  );
  await screen.findByText(/Classificação confirmada/);
  const select = screen.getByRole("combobox");
  const confirm = screen.getByRole("button", {
    name: "Confirmar classificação das despesas",
  });
  expect(select.textContent).toBe("Essencial");
  await chooseClassification(user, select, "A classificar");
  expect(confirm).toHaveProperty("disabled", true);
  await chooseClassification(user, select, "Não essencial");
  act(() => {
    fireEvent.click(confirm);
    fireEvent.click(confirm);
  });
  expect(
    await screen.findByRole("button", { name: "Confirmando…" }),
  ).toHaveProperty("disabled", true);
  expect(
    request.mock.calls.filter(([, init]) => init?.method === "POST"),
  ).toHaveLength(1);
  rejectSave(
    Response.json({ message: "Não foi possível salvar" }, { status: 503 }),
  );
  expect(await screen.findByRole("alert")).toHaveProperty(
    "textContent",
    "Não foi possível salvar",
  );
});

it("reports a failed coverage fetch, can retry, and still uses an unsaved local preview", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ message: "erro" }, { status: 503 }))
    .mockResolvedValueOnce(
      Response.json({
        month: "2026-11",
        status: "blocked",
        reason: "Conta não conferida.",
      }),
    );
  vi.stubGlobal("fetch", request);
  renderReview();
  const user = userEvent.setup();
  await user.click(
    screen.getByRole("button", { name: "Revisar despesas essenciais pagas" }),
  );
  expect(await screen.findByRole("alert")).toHaveProperty(
    "textContent",
    "Não foi possível verificar as despesas agora.",
  );
  await user.click(
    screen.getByRole("button", { name: "Atualizar verificação" }),
  );
  expect(await screen.findByText("Conta não conferida.")).toBeTruthy();
  expect(screen.getByText("As marcações não são salvas.")).toBeTruthy();
});

it("does not fetch owner-specific evidence without an authenticated owner", async () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  render(
    <FinancialPaidEssentialReview
      month="2026-11"
      expenses={[]}
      realizedEntries={[]}
      pendingReconciliation={false}
    />,
    { wrapper: QueryClientWrapper },
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Revisar despesas essenciais pagas" }),
  );
  expect(screen.getByText(/Cobertura não comprovada/)).toBeTruthy();
  expect(request).not.toHaveBeenCalled();
});

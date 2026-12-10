// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  render,
  screen,
  within,
  fireEvent,
  cleanup,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  MonthlyContributionRow,
  MonthlyContributionTarget,
  ContributionReviewLine,
} from "@/app/(private)/financas/_components/monthly-contribution";
import type { MonthlyContribution } from "@/lib/monthly-contribution";

const m = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ apiRequest: m.api }));
const month = "2026-01";
const stored = (amountCents: string, period = month): MonthlyContribution => ({
  month: period,
  amountCents,
  source: "client_reported",
  confirmedAt: "2026-01-09T16:00:00Z",
});

function renderControls(period = month, withReview = true) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MonthlyContributionRow month={period} owner="fixture" />
      {withReview && <ContributionReviewLine month={period} owner="fixture" />}
    </QueryClientProvider>,
  );
}

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

it("uses one record in Finanças and the review, edits the total, and treats zero as present", async () => {
  let value: MonthlyContribution | null = null;
  const user = userEvent.setup();
  m.api.mockImplementation(async (_path: string, init: RequestInit) => {
    if (init.method === "PUT")
      value = stored(JSON.parse(String(init.body)).amountCents);
    return { contribution: value };
  });
  const first = renderControls();
  expect(screen.queryByRole("dialog")).toBeNull();
  await user.click(
    await screen.findByRole("button", { name: "Registrar aporte" }),
  );
  const d = screen.getByRole("dialog", { name: "Aporte de janeiro de 2026" });
  const field = within(d).getByLabelText("Total do mês em reais");
  await user.click(screen.getByRole("button", { name: "Salvar aporte" }));
  expect(screen.getByRole("alert").textContent).toContain("Informe o total");
  fireEvent.change(field, { target: { value: "-1" } });
  expect((field as HTMLInputElement).value).toBe("");
  fireEvent.change(field, { target: { value: "1234567890123" } });
  expect((field as HTMLInputElement).value).toBe("");
  await user.type(field, "800000");
  await user.click(screen.getByRole("button", { name: "Salvar aporte" }));
  await screen.findByRole("button", { name: "Editar aporte" });
  expect(screen.getAllByText(/R\$\s*8\.000,00/)).toHaveLength(2);
  first.unmount();
  renderControls();
  await user.click(
    await screen.findByRole("button", { name: "Editar aporte" }),
  );
  const edit = screen.getByLabelText<HTMLInputElement>("Total do mês em reais");
  expect(edit.value).toBe("R$ 8.000,00");
  await user.clear(edit);
  await user.type(edit, "1000000");
  await user.click(screen.getByRole("button", { name: "Salvar aporte" }));
  await user.click(
    await screen.findByRole("button", { name: "Editar aporte" }),
  );
  expect(
    screen.getByLabelText<HTMLInputElement>("Total do mês em reais").value,
  ).toBe("R$ 10.000,00");
  await user.click(screen.getByRole("button", { name: "Não aportei" }));
  await screen.findByRole("button", { name: "Editar aporte" });
  expect(
    m.api.mock.calls
      .filter(([, init]) => init?.method === "PUT")
      .map(([, init]) => JSON.parse(init.body)),
  ).toEqual([
    { month, amountCents: "800000" },
    { month, amountCents: "1000000" },
    { month, amountCents: "0" },
  ]);
  expect(screen.getAllByText(/R\$\s*0,00/)).toHaveLength(2);
});

it("shows read errors and retries; a future empty month cannot be recorded", async () => {
  const user = userEvent.setup();
  m.api
    .mockRejectedValueOnce(new Error("read failed"))
    .mockResolvedValue({ contribution: null });
  renderControls("2099-12");
  await screen.findByText(/Não foi possível consultar o aporte/);
  await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
  await screen.findByText("Não informado");
  expect(screen.queryByRole("button", { name: "Registrar aporte" })).toBeNull();
});

it("keeps the form and amount when a write fails, then can close and retry", async () => {
  const user = userEvent.setup();
  m.api
    .mockResolvedValueOnce({ contribution: null })
    .mockRejectedValueOnce(new Error("Banco temporariamente indisponível"))
    .mockRejectedValueOnce("unexpected");
  renderControls(month, false);
  await user.click(
    await screen.findByRole("button", { name: "Registrar aporte" }),
  );
  const amount = screen.getByLabelText<HTMLInputElement>(
    "Total do mês em reais",
  );
  await user.type(amount, "800000");
  await user.click(screen.getByRole("button", { name: "Salvar aporte" }));
  await screen.findByText("Banco temporariamente indisponível");
  expect(amount.value).toBe("R$ 8.000,00");
  await user.click(screen.getByRole("button", { name: "Salvar aporte" }));
  await screen.findByText("Não foi possível salvar o aporte.");
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("keeps the dialog open while a write is in flight", async () => {
  const user = userEvent.setup();
  let finish!: (value: { contribution: MonthlyContribution }) => void;
  const pending = new Promise<{ contribution: MonthlyContribution }>(
    (resolve) => {
      finish = resolve;
    },
  );
  m.api
    .mockResolvedValueOnce({ contribution: null })
    .mockReturnValueOnce(pending);
  renderControls(month, false);
  await user.click(
    await screen.findByRole("button", { name: "Registrar aporte" }),
  );
  await user.click(screen.getByRole("button", { name: "Não aportei" }));
  await screen.findByRole("button", { name: "Salvando…" });
  await user.keyboard("{Escape}");
  expect(screen.getByRole("dialog")).toBeTruthy();
  finish({ contribution: stored("0") });
  await screen.findByRole("button", { name: "Editar aporte" });
  expect(screen.queryByRole("dialog")).toBeNull();
});

function renderTarget(period = month) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MonthlyContributionTarget month={period} owner="fixture" />
    </QueryClientProvider>,
  );
}
it("saves the goal independently in the same monthly flow and keeps zero explicit", async () => {
  const user = userEvent.setup();
  m.api
    .mockResolvedValueOnce({ target: null })
    .mockImplementation(async (_url, init) => ({
      target: JSON.parse(init.body),
    }));
  renderTarget();
  await user.click(await screen.findByRole("button", { name: "Definir meta" }));
  expect(screen.getByRole("dialog").textContent).toContain("janeiro de 2026");
  await user.click(screen.getByRole("button", { name: "Salvar meta" }));
  expect(screen.getByRole("alert").textContent).toContain("Informe o valor");
  const input = screen.getByLabelText("Meta em reais");
  fireEvent.change(input, { target: { value: "-1" } });
  fireEvent.change(input, { target: { value: "1234567890123" } });
  expect((input as HTMLInputElement).value).toBe("");
  await user.type(input, "0");
  await user.click(screen.getByRole("button", { name: "Salvar meta" }));
  await user.click(await screen.findByRole("button", { name: "Editar meta" }));
  expect(screen.getByLabelText<HTMLInputElement>("Meta em reais").value).toBe(
    "R$ 0,00",
  );
  expect(m.api.mock.calls.at(-1)?.[0]).toBe(
    "/api/finance-review/contribution/target",
  );
});
it("keeps write failures in the dialog and does not let a pending save dismiss it", async () => {
  const user = userEvent.setup();
  let finish!: (reason: Error) => void;
  m.api
    .mockResolvedValueOnce({ target: { month, amountCents: "500" } })
    .mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        finish = reject;
      }),
    );
  renderTarget();
  await user.click(await screen.findByRole("button", { name: "Editar meta" }));
  await user.click(screen.getByRole("button", { name: "Salvar meta" }));
  await screen.findByRole("button", { name: "Salvando…" });
  await user.keyboard("{Escape}");
  expect(screen.getByRole("dialog")).toBeTruthy();
  finish(new Error("database offline"));
  await screen.findByText("Não foi possível salvar a meta. Tente novamente.");
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
});
it("offers a retry on read failure and does not edit future goals", async () => {
  const user = userEvent.setup();
  m.api
    .mockRejectedValueOnce(new Error("read"))
    .mockResolvedValue({ target: null });
  renderTarget("2099-12");
  await user.click(
    await screen.findByRole("button", { name: "Tentar consultar meta" }),
  );
  await screen.findByText("Não definida");
  expect(screen.queryByRole("button", { name: "Definir meta" })).toBeNull();
});

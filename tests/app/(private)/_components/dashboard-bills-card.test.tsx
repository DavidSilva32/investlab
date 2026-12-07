// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DashboardBillsCard } from "@/app/(private)/_components/dashboard-bills-card";
import type { FinancialBill } from "@/lib/financial-bills";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client", () => ({ apiRequest: request }));

afterEach(() => {
  cleanup();
  request.mockReset();
});

function show(variant?: "summary" | "details") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <DashboardBillsCard variant={variant} />
    </QueryClientProvider>,
  );
}

it("labels projection, includes direct links, keeps the list short and lets the user expand it", async () => {
  const user = userEvent.setup();
  const due: FinancialBill = {
    id: "weekly",
    source: "recurrence",
    description: "Conta semanal",
    amount: "39.90",
    dueDate: "2027-01-02",
  };
  request.mockResolvedValue({
    overdueSince: "2026-01-01",
    through: "2027-01-07",
    overdue: Array.from({ length: 4 }, (_, i) => ({
      id: `bill ${i}`,
      source: "entry",
      description: `Conta ${i}`,
      amount: null,
      dueDate: "2026-12-30",
    })),
    upcoming: [due],
  });
  show();
  expect(screen.getByText("Carregando contas…")).toBeTruthy();
  expect(
    (await screen.findByRole("link", { name: /^Conta 0/ })).getAttribute(
      "href",
    ),
  ).toBe("/financas?mes=2026-12&lancamento=bill%200");
  const recurring = screen.getByRole("link", { name: /^Conta semanal/ });
  expect(recurring.textContent).toContain("Recorrência prevista");
  expect(recurring.textContent).toMatch(/39,90/);
  const target = screen.getByRole("region", { name: "Contas a pagar" });
  expect(target.id).toBe("contas-a-pagar");
  expect(target.getAttribute("tabindex")).toBe("-1");

  expect(recurring.getAttribute("href")).toBe(
    "/financas?mes=2027-01&gerenciar=recorrencias&recorrencia=weekly",
  );
  expect(screen.getAllByText("Sem valor").length).toBeGreaterThan(0);
  const showMore = screen.getByRole("button", { name: "Ver mais (1)" });
  expect(showMore.getAttribute("aria-expanded")).toBe("false");
  expect(showMore.className).toContain("xl:hidden");
  await user.click(showMore);
  expect(showMore.getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByRole("link", { name: /^Conta 3/ })).toBeTruthy();
});

it("keeps the working group when only one group has bills", async () => {
  request.mockResolvedValue({
    overdueSince: "2026-01-01",
    through: "2027-01-07",
    overdue: [],
    upcoming: [
      {
        id: "only",
        source: "entry",
        description: "Uma conta",
        dueDate: "2027-01-07",
        amount: "2.00",
      },
    ],
  });
  show();
  await screen.findByRole("link", { name: /Uma conta/ });
  expect(screen.queryByText("Vencidas", { exact: true })).toBeNull();
});

it("shows read failure separately from an empty period and retries without mutation", async () => {
  const user = userEvent.setup();
  request.mockRejectedValueOnce(new Error("Falha")).mockResolvedValueOnce({
    overdueSince: "2026-01-01",
    through: "2027-01-07",
    overdue: [],
    upcoming: [],
  });
  show();
  expect((await screen.findByRole("alert")).textContent).toBe(
    "Não foi possível carregar as contas.",
  );
  await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
  expect(
    await screen.findByText("Nenhuma conta pendente nesse período."),
  ).toBeTruthy();
  expect(request.mock.calls).toEqual(
    Array.from({ length: 2 }, () => [
      "/api/financial-entries/upcoming-bills",
      undefined,
      "Não foi possível carregar as contas.",
    ]),
  );
});

it("uses the right column for the extra bills when only one group has items", async () => {
  request.mockResolvedValue({
    overdueSince: "2026-01-01",
    through: "2027-01-07",
    overdue: [],
    upcoming: Array.from({ length: 4 }, (_, index) => ({
      id: `upcoming-${index}`,
      source: "entry",
      description: `Conta futura ${index + 1}`,
      amount: "20.00",
      dueDate: "2027-01-05",
    })),
  });
  show();
  const heading = await screen.findByRole("heading", {
    name: "Hoje e próximos 7 dias",
  });
  expect(heading.parentElement?.parentElement?.className).toContain(
    "xl:col-span-2",
  );
  expect(heading.closest("[data-state]")?.className).toContain(
    "xl:grid-cols-2",
  );

  const button = screen.getByRole("button", { name: "Ver mais (1)" });
  expect(button.getAttribute("aria-expanded")).toBe("false");
  const content = screen
    .getByText("Conta futura 4")
    .closest('div[data-state="closed"]');
  expect(content?.className).toContain("xl:data-[state=closed]:block");
  expect(content?.textContent).toContain("Conta futura 4");
});

it("summarizes bill counts without exposing rows and links to the keyboard-focusable details", async () => {
  const user = userEvent.setup();
  const bill: FinancialBill = {
    id: "sample",
    source: "entry",
    description: "Conta de exemplo",
    amount: "39.90",
    dueDate: "2027-01-02",
  };
  request.mockResolvedValue({
    overdueSince: "2026-01-01",
    through: "2027-01-07",
    overdue: [bill, { ...bill, id: "second" }],
    upcoming: [bill],
  });
  show("summary");
  const link = await screen.findByRole("link", { name: "Ver contas a pagar" });
  expect(link.getAttribute("href")).toBe("/financas#contas-a-pagar");
  expect(screen.getByText("Vencidas").nextElementSibling?.textContent).toMatch(
    /79,80/,
  );
  expect(
    screen.getByText("Hoje e próximos 7 dias").nextElementSibling?.textContent,
  ).toMatch(/39,90/);
  expect(screen.getByText(/2 contas · Desde/)).toBeTruthy();
  expect(screen.getByText(/1 conta · Até/)).toBeTruthy();
  expect(screen.queryByText("Conta de exemplo")).toBeNull();

  expect(screen.queryByText(/Vencidas desde/)).toBeNull();
  await user.tab();
  expect(document.activeElement).toBe(link);
  expect(request).toHaveBeenCalledTimes(1);
});

it("does not add a details link to an empty home summary", async () => {
  request.mockResolvedValue({
    overdueSince: "2026-01-01",
    through: "2027-01-07",
    overdue: [],
    upcoming: [],
  });
  show("summary");
  expect(
    await screen.findByText("Nenhuma conta pendente nesse período."),
  ).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Ver contas a pagar" })).toBeNull();
});

it("keeps a real zero as currency, marks a partial subtotal and identifies recurrence estimates", async () => {
  const upcoming: FinancialBill = {
    id: "future",
    source: "recurrence",
    description: "Recorrência",
    dueDate: "2027-01-04",
    amount: "0",
  };
  request.mockResolvedValue({
    overdueSince: "2026-01-01",
    through: "2027-01-07",
    overdue: [],
    upcoming: [upcoming, { ...upcoming, id: "missing", amount: null }],
  });
  show("summary");
  await screen.findByRole("link", { name: "Ver contas a pagar" });
  expect(screen.getByText("Nenhuma conta")).toBeTruthy();
  expect(screen.getByText(/0,00/)).toBeTruthy();
  expect(screen.getByText("Subtotal informado · 1 sem valor")).toBeTruthy();
  expect(screen.getByText("Inclui recorrências previstas")).toBeTruthy();
});

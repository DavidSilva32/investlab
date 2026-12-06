// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { AuditTrail } from "@/app/(private)/admin/auditoria/_components/audit-trail";

vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  type Choice = { value: string; change: (value: string) => void };
  const Context = React.createContext<Choice>({ value: "", change: () => {} });
  return {
    Select: ({
      value,
      onValueChange,
      children,
    }: {
      value: string;
      onValueChange: (v: string) => void;
      children: React.ReactNode;
    }) => (
      <Context.Provider value={{ value, change: onValueChange }}>
        {children}
      </Context.Provider>
    ),
    SelectTrigger: ({ id }: { id: string }) => <span id={id} />,
    SelectValue: () => null,
    SelectContent: ({ children }: { children: React.ReactNode }) => {
      const { value, change } = React.useContext(Context);
      return (
        <select value={value} onChange={(event) => change(event.target.value)}>
          {children}
        </select>
      );
    },
    SelectItem: ({
      value,
      children,
    }: {
      value: string;
      children: React.ReactNode;
    }) => <option value={value}>{children}</option>,
  };
});
const action = {
  id: "action-1",
  actorId: "first-admin",
  actorName: "Admin fictício",
  targetId: "target-123456789",
  occurredAt: "2026-12-05T03:00:00Z",
  action: "SUPPORT_STARTED",
  result: "APPLIED",
  supportReason: "HELP_REQUEST",
};
const clients: QueryClient[] = [];
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((query) => query.clear());
  vi.unstubAllGlobals();
});
function mount(fetcher: (url: string) => Response | Promise<Response>) {
  const request = vi.fn(async (url: string) => fetcher(url));
  vi.stubGlobal("fetch", request);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  clients.push(client);
  render(
    <QueryClientProvider client={client}>
      <AuditTrail />
    </QueryClientProvider>,
  );
  return request;
}

it("shows only audit metadata and applies date, action and actor filters", async () => {
  const user = userEvent.setup();
  const request = mount(() =>
    Response.json({
      events: [
        action,
        {
          ...action,
          id: "action-2",
          actorName: null,
          actorId: "old-admin",
          targetId: null,
          action: "ACCOUNT_REMOVED",
          result: "DENIED",
          supportReason: null,
        },
      ],
      nextCursor: "fixture-cursor",
    }),
  );
  await screen.findByText("Pedido de ajuda");
  const filters = screen.getByRole("region", { name: "Filtros" });
  const fromField = screen.getByLabelText("De");
  const throughField = screen.getByLabelText("Até");
  expect(filters.contains(fromField)).toBe(true);
  expect(filters.contains(throughField)).toBe(true);
  expect(
    fromField.compareDocumentPosition(throughField) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    [...filters.querySelectorAll("label")].map((label) => label.textContent),
  ).toEqual(["De", "Até", "Ação", "Pessoa"]);
  expect(screen.getAllByText("Administrador removido")).toHaveLength(2);
  expect(screen.getByText("Concluída")).toBeTruthy();
  expect(screen.getByText("Não realizada")).toBeTruthy();
  expect(
    screen.getByRole("button", { name: "Ver ações anteriores" }),
  ).toBeTruthy();

  fireEvent.change(screen.getByLabelText("De"), {
    target: { value: "01/12/2026" },
  });
  fireEvent.change(screen.getByLabelText("Até"), {
    target: { value: "06/12/2026" },
  });
  const [actions, actors] = screen.getAllByRole("combobox");
  await user.selectOptions(actions!, "SUPPORT_STARTED");
  await user.selectOptions(actors!, "first-admin");
  await waitFor(() =>
    expect(request.mock.calls.at(-1)?.[0]).toContain(
      "from=2026-12-01&through=2026-12-06&action=SUPPORT_STARTED&actor=first-admin",
    ),
  );
  await user.selectOptions(actions!, "ALL");
  await user.selectOptions(actors!, "ALL");
  await user.click(screen.getByRole("button", { name: "Limpar filtros" }));
  await waitFor(() =>
    expect(request.mock.calls.at(-1)?.[0]).toBe("/api/admin/audit?"),
  );
});

it("handles loading and an empty range", async () => {
  mount(async () => Response.json({ events: [], hasMore: false }));
  expect(screen.getByRole("status").textContent).toContain("Carregando");
  expect(
    (await screen.findByText(/Nenhuma ação encontrada/)).textContent,
  ).toContain("período");
});

it("shows an audit read error without exposing data", async () => {
  mount(() =>
    Response.json({ message: "Auditoria indisponível." }, { status: 503 }),
  );
  expect((await screen.findByRole("alert")).textContent).toBe(
    "Auditoria indisponível.",
  );
  expect(
    screen.queryByRole("list", { name: "Ações administrativas" }),
  ).toBeNull();
});

it("opens the shared calendar and clears a partially typed date", async () => {
  const user = userEvent.setup();
  const request = mount(() => Response.json({ events: [], hasMore: false }));
  await screen.findByText(/Nenhuma ação encontrada/);
  await user.click(
    screen.getByRole("button", { name: "Abrir calendário para De" }),
  );
  expect(await screen.findByRole("grid")).toBeTruthy();
  await user.keyboard("{Escape}");
  const from = screen.getByLabelText<HTMLInputElement>("De");
  await user.type(from, "1212");
  expect(from.value).toBe("12/12");
  await user.click(screen.getByRole("button", { name: "Limpar filtros" }));
  expect(screen.getByLabelText<HTMLInputElement>("De").value).toBe("");
  expect(request.mock.calls.every(([url]) => !url.includes("from="))).toBe(
    true,
  );
});

it("does not search with an inverted range", async () => {
  const request = mount(() => Response.json({ events: [], hasMore: false }));
  await screen.findByText(/Nenhuma ação encontrada/);
  fireEvent.change(screen.getByLabelText("De"), {
    target: { value: "06/12/2026" },
  });
  fireEvent.change(screen.getByLabelText("Até"), {
    target: { value: "01/12/2026" },
  });
  expect(screen.getByRole("alert").textContent).toContain(
    "posterior à inicial",
  );
  expect(request.mock.calls.some(([url]) => url.includes("through="))).toBe(
    false,
  );
  expect(screen.queryByRole("status")).toBeNull();
});

it("keeps the first page and resets the cursor when filters change", async () => {
  const user = userEvent.setup();
  const rows = Array.from({ length: 50 }, (_, index) => ({
    ...action,
    id: String(index + 2),
    actorName: `Admin fictício ${index + 2}`,
  }));
  const request = mount((url) => {
    if (url.includes("cursor=")) {
      return Response.json({
        events: [{ ...action, id: "1", actorName: "Anterior" }],
        nextCursor: null,
      });
    }
    return Response.json({ events: rows, nextCursor: "fixture-cursor" });
  });
  await within(
    await screen.findByRole("list", { name: "Ações administrativas" }),
  ).findByText("Admin fictício 51");
  await user.click(
    screen.getByRole("button", { name: "Ver ações anteriores" }),
  );
  expect(
    await within(
      screen.getByRole("list", { name: "Ações administrativas" }),
    ).findByText("Anterior"),
  ).toBeTruthy();
  expect(screen.getAllByRole("listitem")).toHaveLength(51);
  expect(
    screen.queryByRole("button", { name: "Ver ações anteriores" }),
  ).toBeNull();
  await user.selectOptions(
    screen.getAllByRole("combobox")[0]!,
    "SUPPORT_STARTED",
  );
  await waitFor(() =>
    expect(request.mock.calls.at(-1)?.[0]).toBe(
      "/api/admin/audit?action=SUPPORT_STARTED",
    ),
  );
  expect(screen.queryByText("Anterior")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Limpar filtros" }));
  await waitFor(() =>
    expect(request.mock.calls.at(-1)?.[0]).toBe("/api/admin/audit?"),
  );
  expect(screen.queryByText("Anterior")).toBeNull();
});

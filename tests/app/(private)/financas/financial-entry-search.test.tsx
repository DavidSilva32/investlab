// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { FinancialEntrySearch } from "@/app/(private)/financas/_components/financial-entry-search";
import type { FinancialEntrySearchResponse } from "@/lib/financial-entry-search";

const api = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ apiRequest: api.request }));
const fruit = {
  id: "a",
  description: "Café e frutas",
  date: "2026-04-04",
  amount: "49.90",
  category: "Mercado",
  basis: "actual" as const,
};
const bread = {
  id: "b",
  description: "Pão da semana",
  date: "2026-03-02",
  amount: null,
  category: "Mercado",
  basis: "expected" as const,
};
const result = {
  start: "2026-01-01",
  end: "2026-12-31",
  matches: [fruit],
  hasMore: true,
};

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const select = vi.fn();
  const focus = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <FinancialEntrySearch
        categories={[{ id: "market", name: "Mercado" }]}
        onSelect={select}
        onFocusResult={focus}
      />
    </QueryClientProvider>,
  );
  return { select, focus };
}

const requestBody = (index: number) =>
  JSON.parse(String(api.request.mock.calls[index][1].body));

afterEach(() => {
  cleanup();
  api.request.mockReset();
});

it("searches by description, displays period and basis, pages results and hands focus to a selected entry", async () => {
  const user = userEvent.setup();
  const { select, focus } = setup();
  const trigger = screen.getByRole("button", { name: "Buscar lançamento" });
  await user.click(trigger);
  const input = screen.getByLabelText("Descrição");
  expect(
    screen.getByRole("button", { name: "Buscar" }).hasAttribute("disabled"),
  ).toBe(true);
  await user.type(input, "..");
  expect(
    screen.getByRole("button", { name: "Buscar" }).hasAttribute("disabled"),
  ).toBe(true);
  await user.clear(input);
  await user.type(input, "  Café  ");
  let finish!: (data: FinancialEntrySearchResponse) => void;
  api.request.mockReturnValueOnce(
    new Promise<FinancialEntrySearchResponse>((resolve) => {
      finish = resolve;
    }),
  );
  await user.keyboard("{Enter}");
  expect(await screen.findByText("Buscando lançamentos…")).toBeTruthy();
  expect(requestBody(0)).toEqual({ term: "Café", page: 1 });
  finish(result);
  expect(await screen.findByText("01/01/2026 a 31/12/2026")).toBeTruthy();
  expect(
    screen.getByRole("button", { name: "Anterior" }).hasAttribute("disabled"),
  ).toBe(true);
  api.request.mockResolvedValueOnce({
    ...result,
    matches: [bread],
    hasMore: false,
  });
  await user.click(screen.getByRole("button", { name: "Próxima" }));
  expect(await screen.findByText("Página 2")).toBeTruthy();
  expect(requestBody(1)).toEqual({ term: "Café", page: 2 });
  expect(
    screen.getByRole("button", { name: "Próxima" }).hasAttribute("disabled"),
  ).toBe(true);
  expect(screen.getByText("Sem valor")).toBeTruthy();
  expect(screen.getByText(/Mercado · Previsto/)).toBeTruthy();
  expect(select).not.toHaveBeenCalled();

  api.request.mockResolvedValueOnce(result);
  await user.click(screen.getByRole("button", { name: "Anterior" }));
  expect(await screen.findByText("Página 1")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: /Café e frutas/ }));
  expect(select).toHaveBeenCalledWith(fruit);
  await waitFor(() => expect(focus).toHaveBeenCalledOnce());
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("refines, clears and retries a search without exposing the transport error", async () => {
  const user = userEvent.setup();
  setup();
  await user.click(screen.getByRole("button", { name: "Buscar lançamento" }));
  const filters = screen.getByRole("button", { name: "Filtros" });
  expect(filters.getAttribute("aria-expanded")).toBe("false");
  expect(screen.queryByRole("combobox", { name: "Categoria" })).toBeNull();
  filters.focus();
  await user.keyboard("{Enter}");
  expect(filters.getAttribute("aria-expanded")).toBe("true");
  const term = screen.getByLabelText("Descrição");
  const amount = screen.getByLabelText("Valor exato (R$)");
  const category = screen.getByRole("combobox", { name: "Categoria" });
  const clear = screen.getByRole("button", { name: "Limpar filtros" });
  const submit = screen.getByRole("button", { name: "Buscar" });
  expect(clear.hasAttribute("disabled")).toBe(true);
  expect(category.textContent).toBe("Todas");
  category.focus();
  await user.keyboard("{ArrowDown}");
  expect(await screen.findByRole("option", { name: "Todas" })).toBeTruthy();
  await waitFor(() =>
    expect(document.activeElement).toBe(
      screen.getByRole("option", { name: "Todas" }),
    ),
  );
  await user.keyboard("{ArrowDown}{Enter}");
  expect(category.textContent).toBe("Mercado");
  expect(screen.queryByRole("listbox")).toBeNull();
  await user.type(term, "Mercado");
  await user.type(amount, "49.90");
  await user.click(submit);
  expect(screen.getByText("Digite um valor como 49,90.")).toBeTruthy();
  expect(document.activeElement).toBe(amount);
  expect(api.request).not.toHaveBeenCalled();
  await user.clear(amount);
  expect(screen.queryByText("Digite um valor como 49,90.")).toBeNull();
  await user.type(amount, "49,9");
  api.request.mockRejectedValueOnce(new Error("detalhe particular"));
  await user.click(submit);
  expect(
    await screen.findByText("Não foi possível buscar os lançamentos."),
  ).toBeTruthy();
  expect(screen.queryByText("detalhe particular")).toBeNull();
  expect(requestBody(0)).toEqual({
    term: "Mercado",
    categoryId: "market",
    amount: "49.90",
    page: 1,
  });

  const empty = { ...result, matches: [], hasMore: false };
  api.request.mockResolvedValueOnce(empty);
  await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
  expect(await screen.findByText(/Nenhum lançamento encontrado/)).toBeTruthy();
  expect(requestBody(1)).toEqual(requestBody(0));

  api.request.mockResolvedValueOnce(empty);
  await user.click(clear);
  await waitFor(() => expect(api.request).toHaveBeenCalledTimes(3));
  expect(requestBody(2)).toEqual({ term: "Mercado", page: 1 });
  expect((amount as HTMLInputElement).value).toBe("");
  expect(category.textContent).toBe("Todas");
  expect(await screen.findByText(/Nenhum lançamento encontrado/)).toBeTruthy();

  api.request.mockResolvedValueOnce(empty);
  await user.click(submit);
  await waitFor(() => expect(api.request).toHaveBeenCalledTimes(4));
  expect(requestBody(3)).toEqual(requestBody(2));
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
});

it.each([
  ["1.234,56", "1234.56"],
  ["R$ 1.234,56", "1234.56"],
  ["R$\u00a049.900", "49900.00"],
  ["R$ 999.999.999.999,99", "999999999999.99"],
])("normalizes the pasted BRL amount %s", async (input, expected) => {
  const user = userEvent.setup();
  setup();
  api.request.mockResolvedValueOnce(result);
  await user.click(screen.getByRole("button", { name: "Buscar lançamento" }));
  await user.type(screen.getByLabelText("Descrição"), "Mercado");
  await user.click(screen.getByRole("button", { name: "Filtros" }));
  const amount = screen.getByLabelText("Valor exato (R$)");
  await user.click(amount);
  await user.paste(input);
  await user.click(screen.getByRole("button", { name: "Buscar" }));

  await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
  expect(requestBody(0)).toEqual({
    term: "Mercado",
    amount: expected,
    page: 1,
  });
});

it("can clear an unsent value without making a search request", async () => {
  const user = userEvent.setup();
  setup();
  await user.click(screen.getByRole("button", { name: "Buscar lançamento" }));
  await user.click(screen.getByText("Filtros"));
  const amount = screen.getByLabelText("Valor exato (R$)");
  fireEvent.change(amount, { target: { value: "1" } });
  await user.click(screen.getByRole("button", { name: "Limpar filtros" }));
  expect((amount as HTMLInputElement).value).toBe("");
  expect(api.request).not.toHaveBeenCalled();
});

it("removes the category from a search when Todas is selected again", async () => {
  const user = userEvent.setup();
  setup();
  await user.click(screen.getByRole("button", { name: "Buscar lançamento" }));
  await user.type(screen.getByLabelText("Descrição"), "Café");
  await user.click(screen.getByRole("button", { name: "Filtros" }));

  const category = screen.getByRole("combobox", { name: "Categoria" });
  category.focus();
  await user.keyboard("{ArrowDown}");
  const all = await screen.findByRole("option", { name: "Todas" });
  await waitFor(() => expect(document.activeElement).toBe(all));
  await user.keyboard("{ArrowDown}{Enter}");
  expect(category.textContent).toBe("Mercado");

  category.focus();
  await user.keyboard("{ArrowDown}");
  const selected = await screen.findByRole("option", { name: "Mercado" });
  await waitFor(() => expect(document.activeElement).toBe(selected));
  await user.keyboard("{ArrowUp}{Enter}");
  expect(category.textContent).toBe("Todas");

  api.request.mockResolvedValueOnce(result);
  await user.click(screen.getByRole("button", { name: "Buscar" }));
  await waitFor(() => expect(api.request).toHaveBeenCalledOnce());
  expect(requestBody(0)).toEqual({ term: "Café", page: 1 });
  expect(
    await screen.findByRole("button", { name: /Café e frutas/ }),
  ).toBeTruthy();
});

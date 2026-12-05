// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PortfolioTable,
  type PortfolioTableColumn,
} from "@/components/portfolio-table";

type Row = { id: string; name: string; value: number | null };
const bodyCellTexts = () =>
  Array.from(document.querySelectorAll("tbody td:not(:last-child)")).map(
    (cell) => cell.textContent,
  );
const columns: PortfolioTableColumn<Row>[] = [
  {
    id: "name",
    label: "Nome",
    width: "50%",
    value: (row) => row.name,
    render: (row) => row.name,
  },
  {
    id: "value",
    label: "Valor",
    width: "50%",
    className: "text-right",
    value: (row) => row.value,
    render: (row) => row.value ?? "—",
  },
];

it("opens compact details by keyboard and preserves the rendered controls", async () => {
  const user = userEvent.setup();
  const action = vi.fn();
  const compactColumns: PortfolioTableColumn<Row>[] = [
    { ...columns[0], mobileRole: "primary", mobileRender: (row) => row.name },
    { ...columns[1], mobileRole: "value" },
    {
      id: "date",
      label: "Data",
      width: "10%",
      mobileRole: "secondary",
      sortable: false,
      render: () => "25/11/2026",
    },
    {
      id: "actions",
      label: "Ações",
      width: "10%",
      sortable: false,
      render: () => <button onClick={action}>Editar linha</button>,
    },
    {
      id: "selection",
      label: "",
      width: "5%",
      mobileRole: "selection",
      sortable: false,
      render: () => <input aria-label="Selecionar linha" type="checkbox" />,
    },
  ];
  render(
    <PortfolioTable
      columns={compactColumns}
      rows={[{ id: "1", name: "Exemplo", value: 42 }]}
      initialSort={{ id: "name", direction: "asc" }}
      emptyMessage="Vazio"
    />,
  );
  const toggle = screen.getByRole("button", { name: "Ver detalhes: Exemplo" });
  const edit = screen.getByRole("button", { name: "Editar linha" });
  expect(edit.closest("td")?.className).toContain("max-md:hidden");
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  const checkbox = screen.getByRole<HTMLInputElement>("checkbox", {
    name: "Selecionar linha",
  });
  await user.click(checkbox);
  expect(checkbox.checked).toBe(true);
  toggle.focus();
  await user.keyboard("{Enter}");
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(toggle.getAttribute("aria-label")).toBe("Ocultar detalhes: Exemplo");
  expect(edit.closest("td")?.className).not.toContain("max-md:hidden");
  await user.click(edit);
  expect(action).toHaveBeenCalledOnce();
  await user.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(edit.closest("td")?.className).toContain("max-md:hidden");
  await user.click(
    screen.getByRole("button", { name: "Mudar para ordem decrescente" }),
  );
  expect(
    screen.getByRole("button", { name: "Mudar para ordem crescente" }),
  ).toBeTruthy();
  await user.click(screen.getByRole("combobox", { name: "Ordenar por" }));
  await user.click(screen.getByRole("option", { name: "Valor" }));
  expect(
    screen
      .getByRole("columnheader", { name: /Valor/ })
      .getAttribute("aria-sort"),
  ).toBe("ascending");
  cleanup();
});

describe("PortfolioTable", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("uses one fixed table layout and sorts a clicked column in both directions", async () => {
    render(
      <PortfolioTable
        columns={columns}
        rows={[
          { id: "1", name: "Zeta", value: 2 },
          { id: "2", name: "Alfa", value: 1 },
        ]}
        initialSort={{ id: "name", direction: "asc" }}
        emptyMessage="Vazio"
      />,
    );
    expect(document.querySelector("table")?.className).toContain("table-fixed");
    expect(screen.getByRole("button", { name: /Nome/ }).className).toContain(
      "cursor-pointer",
    );
    expect(bodyCellTexts()).toEqual(["Alfa", "1", "Zeta", "2"]);
    await userEvent.click(screen.getByRole("button", { name: /Nome/ }));
    expect(bodyCellTexts()).toEqual(["Zeta", "2", "Alfa", "1"]);
    await userEvent.click(screen.getByRole("button", { name: /Valor/ }));
    expect(bodyCellTexts()).toEqual(["Alfa", "1", "Zeta", "2"]);
  });

  it("returns an active descending sort to ascending", async () => {
    render(
      <PortfolioTable
        columns={columns}
        rows={[
          { id: "1", name: "Zeta", value: 2 },
          { id: "2", name: "Alfa", value: 1 },
        ]}
        initialSort={{ id: "value", direction: "asc" }}
        emptyMessage="Vazio"
      />,
    );
    const value = screen.getByRole("button", { name: /Valor/ });
    await userEvent.click(value);
    await userEvent.click(value);
    expect(bodyCellTexts()).toEqual(["Alfa", "1", "Zeta", "2"]);
  });

  it("renders non-sortable columns as labels instead of sort buttons", () => {
    const columnsWithActions: PortfolioTableColumn<Row>[] = [
      ...columns,
      {
        id: "actions",
        label: "Ações",
        className: "text-right",
        width: "10%",
        sortable: false,
        value: () => null,
        render: () => "Editar",
      },
    ];

    render(
      <PortfolioTable
        columns={columnsWithActions}
        rows={[{ id: "1", name: "Alfa", value: 1 }]}
        initialSort={{ id: "name", direction: "asc" }}
        emptyMessage="Vazio"
      />,
    );

    expect(screen.getByRole("columnheader", { name: "Ações" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Ações/ })).toBeNull();
    expect(screen.getByText("Editar")).toBeTruthy();
  });

  it("renders a caller-provided header in a non-sortable column", () => {
    const header = (
      <input aria-label="Selecionar todos os registros" type="checkbox" />
    );
    const columnsWithHeader: PortfolioTableColumn<Row>[] = [
      {
        id: "selection",
        label: "",
        width: "48px",
        sortable: false,
        header,
        render: () => null,
      },
      ...columns,
    ];

    render(
      <PortfolioTable
        columns={columnsWithHeader}
        rows={[{ id: "1", name: "Alfa", value: 1 }]}
        initialSort={{ id: "name", direction: "asc" }}
        emptyMessage="Vazio"
      />,
    );

    const checkbox = screen.getByRole("checkbox", {
      name: "Selecionar todos os registros",
    });
    expect(checkbox.closest("th")).toBeTruthy();
    expect(
      screen.queryByRole("columnheader", { name: /selection/i }),
    ).toBeNull();
  });

  it("renders rows when every column is non-sortable", () => {
    const staticColumns: PortfolioTableColumn<Row>[] = [
      {
        id: "name",
        label: "Nome",
        width: "50%",
        sortable: false,
        render: (row) => row.name,
      },
      {
        id: "value",
        label: "Valor",
        width: "50%",
        sortable: false,
        render: (row) => row.value ?? "Sem valor",
      },
    ];

    render(
      <PortfolioTable
        columns={staticColumns}
        rows={[{ id: "1", name: "Alfa", value: 42 }]}
        initialSort={{ id: "name", direction: "asc" }}
        emptyMessage="Vazio"
      />,
    );

    expect(bodyCellTexts()).toEqual(["Alfa", "42"]);
    expect(screen.queryByRole("button", { name: /Nome/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Valor/ })).toBeNull();
  });

  it("handles equal values and a null left comparison", () => {
    render(
      <PortfolioTable
        columns={columns}
        rows={[
          { id: "1", name: "Alfa", value: 1 },
          { id: "2", name: "Zeta", value: null },
          { id: "3", name: "Mesmo", value: 1 },
        ]}
        initialSort={{ id: "value", direction: "asc" }}
        emptyMessage="Vazio"
      />,
    );
    expect(bodyCellTexts()).toEqual(["Alfa", "1", "Mesmo", "1", "Zeta", "—"]);
  });
  it("falls back to the first column when the initial key no longer exists", () => {
    render(
      <PortfolioTable
        columns={columns}
        rows={[
          { id: "1", name: "Zeta", value: 2 },
          { id: "2", name: "Alfa", value: 1 },
        ]}
        initialSort={{ id: "removed", direction: "asc" }}
        emptyMessage="Vazio"
      />,
    );
    expect(bodyCellTexts()).toEqual(["Alfa", "1", "Zeta", "2"]);
    expect(
      screen
        .getByRole("columnheader", { name: /Nome/ })
        .getAttribute("aria-sort"),
    ).toBe("ascending");
    expect(
      screen
        .getByRole("columnheader", { name: /Valor/ })
        .getAttribute("aria-sort"),
    ).toBeNull();
  });
  it("keeps null values at the end and renders the empty state", async () => {
    const { rerender } = render(
      <PortfolioTable
        columns={columns}
        rows={[
          { id: "1", name: "Zeta", value: null },
          { id: "2", name: "Alfa", value: 1 },
        ]}
        initialSort={{ id: "value", direction: "asc" }}
        emptyMessage="Vazio"
      />,
    );
    expect(bodyCellTexts()).toEqual(["Alfa", "1", "Zeta", "—"]);
    const valueHeader = screen.getByRole("columnheader", { name: /Valor/ });
    expect(valueHeader.getAttribute("aria-sort")).toBe("ascending");
    await userEvent.click(screen.getByRole("button", { name: /Valor/ }));
    expect(bodyCellTexts()).toEqual(["Alfa", "1", "Zeta", "—"]);
    expect(valueHeader.getAttribute("aria-sort")).toBe("descending");
    rerender(
      <PortfolioTable
        columns={columns}
        rows={[]}
        initialSort={{ id: "value", direction: "desc" }}
        emptyMessage="Vazio"
      />,
    );
    expect(screen.getByText("Vazio")).toBeTruthy();
  });

  it("renders toolbar summary and action with rows and in the empty state", () => {
    const toolbar = <button type="button">Ação da tabela</button>;
    const { rerender } = render(
      <PortfolioTable
        columns={columns}
        rows={[{ id: "1", name: "Alfa", value: 1 }]}
        initialSort={{ id: "name", direction: "asc" }}
        emptyMessage="Vazio"
        toolbar={toolbar}
        toolbarSummary="1 posição disponível"
      />,
    );

    expect(screen.getByText("1 posição disponível")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ação da tabela" })).toBeTruthy();
    expect(document.querySelector("table")).toBeTruthy();

    rerender(
      <PortfolioTable
        columns={columns}
        rows={[]}
        initialSort={{ id: "name", direction: "asc" }}
        emptyMessage="Vazio"
        toolbar={toolbar}
        toolbarSummary="0 posições disponíveis"
      />,
    );

    expect(screen.getByText("0 posições disponíveis")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ação da tabela" })).toBeTruthy();
    expect(screen.getByText("Vazio")).toBeTruthy();
    expect(document.querySelector("table")).toBeNull();
  });

  it("uses default toolbar summaries for rows and an empty table", () => {
    const toolbar = <button type="button">Ação</button>;
    const { rerender } = render(
      <PortfolioTable
        columns={columns}
        rows={[{ id: "1", name: "Alfa", value: 1 }]}
        initialSort={{ id: "name", direction: "asc" }}
        emptyMessage="Vazio"
        toolbar={toolbar}
      />,
    );

    expect(screen.getByText("1 registro")).toBeTruthy();

    rerender(
      <PortfolioTable
        columns={columns}
        rows={[
          { id: "1", name: "Alfa", value: 1 },
          { id: "2", name: "Beta", value: 2 },
        ]}
        initialSort={{ id: "name", direction: "asc" }}
        emptyMessage="Vazio"
        toolbar={toolbar}
      />,
    );

    expect(screen.getByText("2 registros")).toBeTruthy();

    rerender(
      <PortfolioTable
        columns={columns}
        rows={[]}
        initialSort={{ id: "name", direction: "asc" }}
        emptyMessage="Vazio"
        toolbar={toolbar}
      />,
    );

    expect(screen.getByText("Nenhum registro")).toBeTruthy();
  });

  it("paginates long lists accessibly, resets after sorting, and adjusts after rows change", async () => {
    const user = userEvent.setup();
    const rows = Array.from({ length: 23 }, (_, index) => ({
      id: String(index),
      name: `Ativo ${String(index + 1).padStart(2, "0")}`,
      value: index,
    }));
    const { rerender } = render(
      <PortfolioTable
        columns={columns}
        rows={rows}
        initialSort={{ id: "name", direction: "asc" }}
        emptyMessage="Vazio"
      />,
    );

    expect(screen.getByText("Mostrando 1–10 de 23")).toBeTruthy();
    expect(screen.getByText("Ativo 01")).toBeTruthy();
    expect(screen.queryByText("Ativo 11")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Próxima página" }));
    expect(screen.getByText("Mostrando 11–20 de 23")).toBeTruthy();
    expect(screen.getByText("Ativo 11")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Página anterior" }));
    expect(screen.getByText("Mostrando 1–10 de 23")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Próxima página" }));

    await user.click(screen.getByRole("button", { name: /Valor/ }));
    expect(screen.getByText("Mostrando 1–10 de 23")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Próxima página" }));
    await user.click(screen.getByRole("button", { name: "Próxima página" }));
    expect(screen.getByText("Mostrando 21–23 de 23")).toBeTruthy();
    rerender(
      <PortfolioTable
        columns={columns}
        rows={rows.slice(0, 5)}
        initialSort={{ id: "name", direction: "asc" }}
        emptyMessage="Vazio"
      />,
    );
    expect(screen.getByText("Mostrando 1–5 de 5")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Próxima página" }),
    ).toHaveProperty("disabled", true);
  });

  it("allows changing the shared page size and resets pagination after changes", async () => {
    const user = userEvent.setup();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: vi.fn(),
    });
    Object.defineProperty(HTMLElement.prototype, "setPointerCapture", {
      configurable: true,
      value: vi.fn(),
    });
    Object.defineProperty(HTMLElement.prototype, "hasPointerCapture", {
      configurable: true,
      value: vi.fn(() => false),
    });
    Object.defineProperty(HTMLElement.prototype, "releasePointerCapture", {
      configurable: true,
      value: vi.fn(),
    });
    const rows = Array.from({ length: 51 }, (_, index) => ({
      id: String(index),
      name: `Ativo ${String(index + 1).padStart(2, "0")}`,
      value: index,
    }));
    const { rerender } = render(
      <PortfolioTable
        columns={columns}
        rows={rows}
        initialSort={{ id: "name", direction: "asc" }}
        emptyMessage="Vazio"
      />,
    );

    const pageSize = screen.getByRole("combobox", {
      name: "Registros por página",
    });
    expect(pageSize.textContent).toBe("10");
    expect(screen.getByText("Mostrando 1–10 de 51")).toBeTruthy();
    await user.click(pageSize);
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual(["10", "25", "50"]);
    await user.click(screen.getByRole("option", { name: "25" }));
    expect(screen.getByText("Mostrando 1–25 de 51")).toBeTruthy();
    expect(screen.getByText("Ativo 25")).toBeTruthy();
    expect(screen.queryByText("Ativo 26")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Próxima página" }));
    expect(screen.getByText("Mostrando 26–50 de 51")).toBeTruthy();
    await user.click(
      screen.getByRole("combobox", { name: "Registros por página" }),
    );
    await user.click(screen.getByRole("option", { name: "50" }));
    expect(screen.getByText("Mostrando 1–50 de 51")).toBeTruthy();
    expect(screen.getByText("Página 1 de 2")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Próxima página" }));
    expect(screen.getByText("Mostrando 51–51 de 51")).toBeTruthy();
    await user.click(
      screen.getByRole("combobox", { name: "Registros por página" }),
    );
    await user.click(screen.getByRole("option", { name: "10" }));
    expect(screen.getByText("Mostrando 1–10 de 51")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Próxima página" }));
    await user.click(screen.getByRole("button", { name: "Próxima página" }));
    await user.click(screen.getByRole("button", { name: "Próxima página" }));
    await user.click(screen.getByRole("button", { name: "Próxima página" }));
    expect(screen.getByText("Mostrando 41–50 de 51")).toBeTruthy();
    rerender(
      <PortfolioTable
        columns={columns}
        rows={rows.slice(0, 3)}
        initialSort={{ id: "name", direction: "asc" }}
        emptyMessage="Vazio"
      />,
    );
    expect(screen.getByText("Mostrando 1–3 de 3")).toBeTruthy();
    expect(screen.getByText("Página 1 de 1")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Próxima página" }),
    ).toHaveProperty("disabled", true);
  });

  it("keeps filtered counts and page limits consistent with the selected size", async () => {
    const user = userEvent.setup();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: vi.fn(),
    });
    Object.defineProperty(HTMLElement.prototype, "setPointerCapture", {
      configurable: true,
      value: vi.fn(),
    });
    Object.defineProperty(HTMLElement.prototype, "hasPointerCapture", {
      configurable: true,
      value: vi.fn(() => false),
    });
    Object.defineProperty(HTMLElement.prototype, "releasePointerCapture", {
      configurable: true,
      value: vi.fn(),
    });
    const rows = Array.from({ length: 51 }, (_, index) => ({
      id: String(index),
      name: `${index < 35 ? "Alvo" : "Outro"} ${String(index + 1).padStart(2, "0")}`,
      value: index,
    }));
    render(
      <PortfolioTable
        columns={columns}
        rows={rows}
        initialSort={{ id: "name", direction: "asc" }}
        emptyMessage="Vazio"
      />,
    );

    await user.click(
      screen.getByRole("combobox", { name: "Registros por página" }),
    );
    await user.click(screen.getByRole("option", { name: "25" }));
    await user.click(screen.getByRole("button", { name: "Filtros" }));
    await user.type(
      screen.getByRole("textbox", { name: "Valor para Nome" }),
      "Alvo",
    );
    await user.click(screen.getByRole("button", { name: "Filtrar" }));

    expect(screen.getByText("35 de 51 registros")).toBeTruthy();
    expect(screen.getByText("Mostrando 1–25 de 35")).toBeTruthy();
    expect(screen.queryByText("Alvo 26")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Próxima página" }));
    expect(screen.getByText("Mostrando 26–35 de 35")).toBeTruthy();
    expect(screen.getByText("Página 2 de 2")).toBeTruthy();
  });

  it("keeps criteria in draft until apply, combines columns with AND, and resets pagination", async () => {
    const user = userEvent.setup();
    const rows = Array.from({ length: 23 }, (_, index) => ({
      id: String(index),
      name:
        index === 22 ? "Poupança S&P 500 Vanguard ETF" : `Ativo ${index + 1}`,
      value: index === 22 ? 500 : index,
    }));
    render(
      <PortfolioTable
        columns={columns}
        rows={rows}
        initialSort={{ id: "name", direction: "asc" }}
        emptyMessage="Vazio"
      />,
    );

    await user.click(screen.getByRole("button", { name: "Próxima página" }));
    await user.click(screen.getByRole("button", { name: "Próxima página" }));
    await user.click(screen.getByRole("button", { name: "Filtros" }));
    await user.type(
      screen.getByRole("textbox", { name: "Valor para Nome" }),
      "poupanca vanguard",
    );
    await user.click(
      screen.getByRole("button", { name: "Adicionar critério" }),
    );
    await user.type(
      screen.getByRole("textbox", { name: "Valor para Valor" }),
      "500",
    );

    expect(screen.getByText("Mostrando 21–23 de 23")).toBeTruthy();
    expect(screen.getByText("23 registros")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Filtrar" }));
    expect(screen.getByText("Poupança S&P 500 Vanguard ETF")).toBeTruthy();
    expect(screen.getByText("Mostrando 1–1 de 1")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(screen.getByText("Mostrando 1–10 de 23")).toBeTruthy();
  });

  it("searches formatted values instead of sort values and reports empty results", async () => {
    const user = userEvent.setup();
    type FormattedRow = {
      id: string;
      date: number;
      quantity: number;
      amount: number;
    };
    const formattedColumns: PortfolioTableColumn<FormattedRow>[] = [
      {
        id: "date",
        label: "Data",
        width: "33%",
        value: (row) => row.date,
        searchValue: () => "14/10/2026",
        render: () => "14/10/2026",
      },
      {
        id: "quantity",
        label: "Quantidade",
        width: "33%",
        value: (row) => row.quantity,
        searchValue: (row) => row.quantity.toLocaleString("pt-BR"),
        render: (row) => row.quantity.toLocaleString("pt-BR"),
      },
      {
        id: "amount",
        label: "Valor",
        width: "34%",
        value: (row) => row.amount,
        searchValue: () => "R$ 3.010,82",
        render: () => "R$ 3.010,82",
      },
    ];
    render(
      <PortfolioTable
        columns={formattedColumns}
        rows={[
          { id: "1", date: 1791936000000, quantity: 1.5, amount: 3010.82 },
        ]}
        initialSort={{ id: "date", direction: "asc" }}
        emptyMessage="Vazio"
      />,
    );

    await user.click(screen.getByRole("button", { name: "Filtros" }));
    await user.type(
      screen.getByRole("textbox", { name: "Valor para Data" }),
      "14/10/2026",
    );
    await user.click(
      screen.getByRole("button", { name: "Adicionar critério" }),
    );
    await user.type(
      screen.getByRole("textbox", { name: "Valor para Quantidade" }),
      "1,5",
    );
    await user.click(
      screen.getByRole("button", { name: "Adicionar critério" }),
    );
    await user.type(
      screen.getByRole("textbox", { name: "Valor para Valor" }),
      "inexistente",
    );
    await user.click(screen.getByRole("button", { name: "Filtrar" }));
    expect(screen.getByText("Nenhum resultado encontrado.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Limpar filtros" }));
    await user.click(screen.getByRole("button", { name: "Filtros" }));
    await user.type(
      screen.getByRole("textbox", { name: "Valor para Data" }),
      "14/10/2026",
    );
    await user.click(
      screen.getByRole("button", { name: "Adicionar critério" }),
    );
    await user.type(
      screen.getByRole("textbox", { name: "Valor para Quantidade" }),
      "1,5",
    );
    await user.click(
      screen.getByRole("button", { name: "Adicionar critério" }),
    );
    await user.type(
      screen.getByRole("textbox", { name: "Valor para Valor" }),
      "3.010,82",
    );
    await user.click(screen.getByRole("button", { name: "Filtrar" }));
    expect(screen.getByText("R$ 3.010,82")).toBeTruthy();
    expect(screen.getByText("Mostrando 1–1 de 1")).toBeTruthy();
  });

  it("filters exact origin values and discards draft filters on cancel", async () => {
    const user = userEvent.setup();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: vi.fn(),
    });
    Object.defineProperty(HTMLElement.prototype, "setPointerCapture", {
      configurable: true,
      value: vi.fn(),
    });
    Object.defineProperty(HTMLElement.prototype, "hasPointerCapture", {
      configurable: true,
      value: vi.fn(() => false),
    });
    Object.defineProperty(HTMLElement.prototype, "releasePointerCapture", {
      configurable: true,
      value: vi.fn(),
    });
    type OriginRow = Row & { source: string; instrumentKind: string };
    const rows: OriginRow[] = [
      {
        id: "1",
        name: "VOO",
        value: 100,
        source: "Manual",
        instrumentKind: "ETF",
      },
      {
        id: "2",
        name: "CDB",
        value: 200,
        source: "B3",
        instrumentKind: "FIXED_INCOME",
      },
      {
        id: "3",
        name: "Desconhecido",
        value: 300,
        source: "B3",
        instrumentKind: "UNKNOWN",
      },
    ];
    const originColumns: PortfolioTableColumn<OriginRow>[] = [
      ...columns,
      {
        id: "source",
        label: "Origem",
        width: "20%",
        value: (row) => row.source,
        searchValue: (row) => row.source,
        filterOptions: [
          { value: "Manual", label: "Manual" },
          { value: "B3", label: "B3" },
        ],
        render: (row) => row.source || "—",
      },
      {
        id: "instrumentKind",
        label: "Tipo",
        width: "20%",
        value: (row) => row.instrumentKind,
        searchValue: (row) => row.instrumentKind,
        filterOptions: [
          { value: "ETF", label: "ETF" },
          { value: "FIXED_INCOME", label: "Renda fixa" },
          { value: "UNKNOWN", label: "Tipo não identificado" },
        ],
        render: (row) => row.instrumentKind,
      },
    ];
    render(
      <PortfolioTable
        columns={originColumns}
        rows={rows}
        initialSort={{ id: "name", direction: "asc" }}
        emptyMessage="Vazio"
      />,
    );

    await user.click(screen.getByRole("button", { name: "Filtros" }));
    await user.click(screen.getByRole("combobox", { name: "Coluna 1" }));
    await user.click(screen.getByRole("option", { name: "Origem" }));
    await user.click(screen.getByRole("combobox", { name: "Valor 1" }));
    await user.click(screen.getByRole("option", { name: "Manual" }));
    expect(screen.getByText("3 registros")).toBeTruthy();
    expect(screen.getByText("Desconhecido")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.getByText("CDB")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Filtros" }));
    await user.click(screen.getByRole("combobox", { name: "Coluna 1" }));
    await user.click(screen.getByRole("option", { name: "Origem" }));
    await user.click(screen.getByRole("combobox", { name: "Valor 1" }));
    await user.click(screen.getByRole("option", { name: "Manual" }));
    await user.click(screen.getByRole("button", { name: "Filtrar" }));
    expect(screen.getByText("VOO")).toBeTruthy();
    expect(screen.queryByText("CDB")).toBeNull();
    expect(screen.queryByText("Desconhecido")).toBeNull();
    expect(screen.getByText("1 de 3 registros")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(screen.getByText("CDB")).toBeTruthy();
    expect(screen.getByText("Desconhecido")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Filtros" }));
    await user.click(screen.getByRole("combobox", { name: "Coluna 1" }));
    await user.click(screen.getByRole("option", { name: "Origem" }));
    await user.click(screen.getByRole("combobox", { name: "Valor 1" }));
    expect(screen.queryByRole("option", { name: "Desconhecido" })).toBeNull();
    await user.click(screen.getByRole("option", { name: "B3" }));
    await user.click(screen.getByRole("button", { name: "Filtrar" }));
    expect(screen.getByText("CDB")).toBeTruthy();
    expect(screen.queryByText("VOO")).toBeNull();
    expect(screen.getByText("Desconhecido")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Limpar filtros" }));
    await user.click(screen.getByRole("button", { name: "Filtros" }));
    await user.click(screen.getByRole("combobox", { name: "Coluna 1" }));
    await user.click(screen.getByRole("option", { name: "Tipo" }));
    await user.click(screen.getByRole("combobox", { name: "Valor 1" }));
    await user.click(screen.getByRole("option", { name: "ETF" }));
    await user.click(
      screen.getByRole("button", { name: "Adicionar critério" }),
    );
    await user.click(screen.getByRole("combobox", { name: "Coluna 2" }));
    await user.click(screen.getByRole("option", { name: "Origem" }));
    await user.click(screen.getByRole("combobox", { name: "Valor 2" }));
    await user.click(screen.getByRole("option", { name: "Manual" }));
    await user.click(screen.getByRole("button", { name: "Filtrar" }));
    expect(screen.getByText("VOO")).toBeTruthy();
    expect(screen.queryByText("CDB")).toBeNull();
    expect(screen.queryByText("Desconhecido")).toBeNull();
  }, 10_000);

  it("names each criterion control with its index", async () => {
    const user = userEvent.setup();
    render(
      <PortfolioTable
        columns={columns}
        rows={[{ id: "1", name: "Alfa", value: 1 }]}
        initialSort={{ id: "name", direction: "asc" }}
        emptyMessage="Vazio"
      />,
    );

    await user.click(screen.getByRole("button", { name: "Filtros" }));
    await user.click(
      screen.getByRole("button", { name: "Adicionar critério" }),
    );
    expect(screen.getByRole("combobox", { name: "Coluna 1" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Coluna 2" })).toBeTruthy();
    expect(
      screen.getByRole("textbox", { name: "Valor para Nome" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("textbox", { name: "Valor para Valor" }),
    ).toBeTruthy();
  });

  it("uses null search values as non-matches and shows the toolbar in empty results", async () => {
    const user = userEvent.setup();
    const nullableColumns: PortfolioTableColumn<Row>[] = [
      ...columns,
      {
        id: "optional",
        label: "Opcional",
        width: "20%",
        value: () => null,
        searchValue: () => null,
        render: () => "—",
      },
    ];
    render(
      <PortfolioTable
        columns={nullableColumns}
        rows={[{ id: "1", name: "Alfa", value: 1 }]}
        initialSort={{ id: "name", direction: "asc" }}
        emptyMessage="Vazio"
        toolbar={<button type="button">Adicionar</button>}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Filtros" }));
    await user.type(
      screen.getByRole("textbox", { name: "Valor para Nome" }),
      "Alfa",
    );
    await user.click(
      screen.getByRole("button", { name: "Adicionar critério" }),
    );
    await user.click(screen.getByRole("combobox", { name: "Coluna 2" }));
    await user.click(screen.getByRole("option", { name: "Opcional" }));
    await user.type(
      screen.getByRole("textbox", { name: "Valor para Opcional" }),
      "qualquer valor",
    );
    await user.click(screen.getByRole("button", { name: "Filtrar" }));

    expect(screen.getByText("Nenhum resultado encontrado.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Adicionar" })).toBeTruthy();
    expect(document.querySelector("table")).toBeNull();
  });

  it("shows singular and plural filtered summaries alongside a toolbar", async () => {
    const user = userEvent.setup();
    const toolbar = <button type="button">Adicionar</button>;
    const { rerender } = render(
      <PortfolioTable
        columns={columns}
        rows={[
          { id: "1", name: "Alfa", value: 1 },
          { id: "2", name: "Beta", value: 2 },
        ]}
        initialSort={{ id: "name", direction: "asc" }}
        emptyMessage="Vazio"
        toolbar={toolbar}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Filtros" }));
    await user.type(
      screen.getByRole("textbox", { name: "Valor para Nome" }),
      "alfa",
    );
    await user.click(screen.getByRole("button", { name: "Filtrar" }));
    expect(screen.getByText("1 de 2 registros")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Filtros 1" }));
    await user.clear(screen.getByRole("textbox", { name: "Valor para Nome" }));
    await user.type(
      screen.getByRole("textbox", { name: "Valor para Nome" }),
      "a",
    );
    await user.click(screen.getByRole("button", { name: "Filtrar" }));
    expect(screen.getByText("2 de 2 registros")).toBeTruthy();

    rerender(
      <PortfolioTable
        columns={columns}
        rows={[{ id: "1", name: "Alfa", value: 1 }]}
        initialSort={{ id: "name", direction: "asc" }}
        emptyMessage="Vazio"
        toolbar={toolbar}
      />,
    );
    expect(screen.getByText("1 de 1 registro")).toBeTruthy();
  });

  it("shows no results when an applied filter refers to a removed column", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <PortfolioTable
        columns={columns}
        rows={[{ id: "1", name: "Alfa", value: 1 }]}
        initialSort={{ id: "name", direction: "asc" }}
        emptyMessage="Vazio"
      />,
    );

    await user.click(screen.getByRole("button", { name: "Filtros" }));
    await user.type(
      screen.getByRole("textbox", { name: "Valor para Nome" }),
      "alfa",
    );
    await user.click(screen.getByRole("button", { name: "Filtrar" }));
    expect(screen.getByText("Alfa")).toBeTruthy();

    rerender(
      <PortfolioTable
        columns={[columns[1]]}
        rows={[{ id: "1", name: "Alfa", value: 1 }]}
        initialSort={{ id: "value", direction: "asc" }}
        emptyMessage="Vazio"
      />,
    );
    expect(screen.getByText("Nenhum resultado encontrado.")).toBeTruthy();
  });

  it("filters date columns by their ISO value", async () => {
    const user = userEvent.setup();
    type DatedRow = { id: string; date: string; label: string };
    const dateColumns: PortfolioTableColumn<DatedRow>[] = [
      {
        id: "date",
        label: "Data",
        width: "50%",
        filterType: "date",
        value: (row) => row.date,
        render: (row) => row.date,
      },
      {
        id: "label",
        label: "Descrição",
        width: "50%",
        value: (row) => row.label,
        render: (row) => row.label,
      },
    ];
    render(
      <PortfolioTable
        columns={dateColumns}
        rows={[
          { id: "1", date: "2026-02-01", label: "Vencimento correto" },
          { id: "2", date: "2026-02-02", label: "Outro vencimento" },
        ]}
        initialSort={{ id: "date", direction: "asc" }}
        emptyMessage="Vazio"
      />,
    );

    await user.click(screen.getByRole("button", { name: "Filtros" }));
    await user.type(
      screen.getByRole("textbox", { name: "Valor 1" }),
      "01022026",
    );
    await user.click(screen.getByRole("button", { name: "Filtrar" }));

    expect(screen.getByText("Vencimento correto")).toBeTruthy();
    expect(screen.queryByText("Outro vencimento")).toBeNull();
  });

  it("filters currency columns by the exact masked amount", async () => {
    const user = userEvent.setup();
    type AmountRow = { id: string; name: string; amount: number };
    const amountColumns: PortfolioTableColumn<AmountRow>[] = [
      {
        id: "name",
        label: "Lançamento",
        width: "50%",
        value: (row) => row.name,
        render: (row) => row.name,
      },
      {
        id: "amount",
        label: "Valor",
        width: "50%",
        value: (row) => row.amount,
        filterType: "currency",
        render: (row) => row.amount,
      },
    ];
    render(
      <PortfolioTable
        columns={amountColumns}
        rows={[
          { id: "1", name: "Aluguel", amount: 550 },
          { id: "2", name: "Energia", amount: 200 },
        ]}
        initialSort={{ id: "name", direction: "asc" }}
        emptyMessage="Vazio"
      />,
    );

    await user.click(screen.getByRole("button", { name: "Filtros" }));
    await user.click(screen.getByRole("combobox", { name: "Coluna 1" }));
    await user.click(screen.getByRole("option", { name: "Valor" }));
    const amount = screen.getByRole("textbox", { name: "Valor 1" });
    await user.type(amount, "55000");
    expect((amount as HTMLInputElement).value).toBe("R$ 550,00");
    await user.click(screen.getByRole("button", { name: "Filtrar" }));
    expect(screen.getByText("Aluguel")).toBeTruthy();
    expect(screen.queryByText("Energia")).toBeNull();
  });
});

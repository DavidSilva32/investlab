// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PortfolioClassificationList,
  type PortfolioPosition,
} from "@/app/(private)/portfolio/_components/portfolio-classification-list";

const positions: PortfolioPosition[] = [
  {
    id: "b8b74f5e-784e-4ef6-aa9e-3ad9b330ca1a",
    product: "CDB",
    institution: "Banco Exemplo",
    estimatedValue: 1000,
    canonicalValueCents: "100000",
    totalValue: "900",
    classification: {
      assetClass: "Renda fixa",
      subClass: "CDB pós-fixado",
      geography: null,
    },
    classificationSource: "inferred",
  },
  {
    id: "a98bde34-1730-42ab-8c9c-97a88b52a7df",
    product: "Fundo Imobiliário",
    institution: "Corretora Exemplo",
    totalValue: "500",
    canonicalValueCents: "50000",
    classification: {
      assetClass: "Renda variável",
      subClass: "FII",
      geography: "Brasil",
    },
    classificationSource: "manual",
  },
  {
    id: "e05c0a4d-ace8-49ae-a670-74723a9ff983",
    product: "Produto sem valor",
    institution: null,
    estimatedValue: null,
    totalValue: null,
    classification: { assetClass: null, subClass: null, geography: null },
    classificationSource: "unclassified",
  },
];

const pointerMethods = [
  "hasPointerCapture",
  "setPointerCapture",
  "releasePointerCapture",
  "scrollIntoView",
] as const;
const originals = new Map(
  pointerMethods.map((method) => [
    method,
    Object.getOwnPropertyDescriptor(Element.prototype, method),
  ]),
);

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Object.defineProperty(Element.prototype, "hasPointerCapture", {
    configurable: true,
    value: () => false,
  });
  Object.defineProperty(Element.prototype, "setPointerCapture", {
    configurable: true,
    value: () => {},
  });
  Object.defineProperty(Element.prototype, "releasePointerCapture", {
    configurable: true,
    value: () => {},
  });
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    value: () => {},
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  for (const [method, descriptor] of originals) {
    if (descriptor)
      Object.defineProperty(Element.prototype, method, descriptor);
    else {
      delete (
        Element.prototype as Partial<
          Record<(typeof pointerMethods)[number], unknown>
        >
      )[method];
    }
  }
});

describe("PortfolioClassificationList", () => {
  it("distinguishes no missing classes from a search with no matches", async () => {
    const user = userEvent.setup();
    const props = { saving: false, onSave: vi.fn(), onSaveBulk: vi.fn() };
    const { rerender } = render(
      <PortfolioClassificationList
        {...props}
        positions={positions.slice(0, 2)}
        reviewMissingClass
      />,
    );
    expect(screen.getByText("Nenhuma posição sem classe.")).toBeTruthy();
    rerender(
      <PortfolioClassificationList
        {...props}
        positions={positions}
        reviewMissingClass
      />,
    );
    expect(screen.getByText("Produto sem valor")).toBeTruthy();
    await user.type(
      screen.getByLabelText("Buscar por produto ou instituição"),
      "sem correspondência",
    );
    expect(
      screen.getByText("Nenhuma posição corresponde à busca."),
    ).toBeTruthy();
  });

  it("closes the per-position form without saving when the user taps Fechar", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(
      <PortfolioClassificationList
        positions={positions}
        saving={false}
        onSave={onSave}
        onSaveBulk={vi.fn()}
        reviewMissingClass
      />,
    );
    await user.click(
      screen.getByRole("button", { name: "Editar classificação" }),
    );
    await user.click(screen.getByRole("button", { name: "Fechar" }));
    expect(screen.queryByLabelText("Subclasse")).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("limits the list, searches, selects visible items, and applies chosen fields in bulk", async () => {
    const onSaveBulk = vi.fn().mockResolvedValue(true);
    const user = userEvent.setup();
    render(
      <PortfolioClassificationList
        positions={positions}
        saving={false}
        onSave={vi.fn().mockResolvedValue(true)}
        onSaveBulk={onSaveBulk}
      />,
    );
    const disclosure = screen.getByRole("button", {
      name: /Mostrar.*classifica/i,
    });
    expect(screen.getByText("3 posições")).toBeTruthy();
    expect(disclosure.getAttribute("aria-expanded")).toBe("false");
    await user.click(disclosure);
    expect(
      screen
        .getByRole("button", { name: /Recolher.*classifica/i })
        .getAttribute("aria-expanded"),
    ).toBe("true");

    const list = screen.getByRole("group", { name: "Lista de posições" });
    expect(list.className).toContain("max-h-[55vh]");
    expect(list.className).toContain("overflow-y-auto");
    expect(screen.getByText("Sem valor atual")).toBeTruthy();
    await user.type(
      screen.getByLabelText("Buscar por produto ou instituição"),
      "corretora",
    );
    expect(screen.getByText("Selecionar resultados (1)")).toBeTruthy();
    await user.click(
      screen.getByRole("checkbox", { name: "Selecionar resultados visíveis" }),
    );
    expect(screen.getByText("3 posições · 1 selecionada")).toBeTruthy();

    await user.click(screen.getByRole("checkbox", { name: "Aplicar classe" }));
    expect(
      screen
        .getByRole("button", { name: "Aplicar aos selecionados" })
        .hasAttribute("disabled"),
    ).toBe(true);
    await user.click(screen.getByRole("combobox", { name: "Classe em lote" }));
    await user.click(
      await screen.findByRole("option", { name: "Não informado" }),
    );
    await user.click(
      screen.getByRole("checkbox", { name: "Aplicar subclasse" }),
    );
    await user.type(screen.getByLabelText("Subclasse em lote"), "  FII  ");
    await user.click(
      screen.getByRole("checkbox", { name: "Aplicar geografia" }),
    );
    await user.click(
      screen.getByRole("combobox", { name: "Geografia em lote" }),
    );
    await user.click(
      await screen.findByRole("option", {
        name: "Global",
      }),
    );
    await user.click(
      screen.getByRole("button", { name: "Aplicar aos selecionados" }),
    );

    await waitFor(() => expect(onSaveBulk).toHaveBeenCalledOnce());
    expect(onSaveBulk).toHaveBeenCalledWith({
      positionIds: [positions[1].id],
      assetClass: null,
      subClass: "FII",
      geography: "Global",
    });
    expect(screen.getByText("3 posições")).toBeTruthy();
    expect(
      screen
        .getByRole("button", { name: "Aplicar aos selecionados" })
        .hasAttribute("disabled"),
    ).toBe(true);
  }, 15000);

  it("preserves hidden selections and allows clearing selected fields", async () => {
    const onSaveBulk = vi.fn().mockResolvedValue(false);
    const user = userEvent.setup();
    render(
      <PortfolioClassificationList
        positions={positions}
        saving={false}
        onSave={vi.fn().mockResolvedValue(false)}
        onSaveBulk={onSaveBulk}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: /Mostrar.*classifica/i }),
    );
    await user.click(
      screen.getByRole("checkbox", { name: "Selecionar resultados visíveis" }),
    );
    await user.type(
      screen.getByLabelText("Buscar por produto ou instituição"),
      "CDB",
    );
    await user.click(
      screen.getByRole("checkbox", { name: "Selecionar resultados visíveis" }),
    );
    expect(screen.getByText("3 posições · 2 selecionadas")).toBeTruthy();
    await user.click(
      screen.getByRole("checkbox", { name: "Aplicar subclasse" }),
    );
    await user.click(
      screen.getByRole("checkbox", { name: "Aplicar subclasse" }),
    );
    await user.click(
      screen.getByRole("checkbox", { name: "Aplicar subclasse" }),
    );
    await user.click(
      screen.getByRole("checkbox", { name: "Aplicar geografia" }),
    );
    await user.click(
      screen.getByRole("combobox", { name: "Geografia em lote" }),
    );
    await user.click(
      await screen.findByRole("option", { name: "Não informado" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Aplicar aos selecionados" }),
    );
    await waitFor(() => expect(onSaveBulk).toHaveBeenCalledOnce());
    expect(onSaveBulk).toHaveBeenCalledWith({
      positionIds: [positions[1].id, positions[2].id],
      subClass: null,
      geography: null,
    });
    expect(screen.getByText("3 posições · 2 selecionadas")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Limpar seleção" }));
    expect(screen.getByText("3 posições")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Limpar seleção" })).toBeNull();
  });

  it("shows an empty search state and disables selecting empty results", async () => {
    const user = userEvent.setup();
    render(
      <PortfolioClassificationList
        positions={positions}
        saving={false}
        onSave={vi.fn().mockResolvedValue(true)}
        onSaveBulk={vi.fn().mockResolvedValue(true)}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: /Mostrar.*classifica/i }),
    );
    await user.type(
      screen.getByLabelText("Buscar por produto ou instituição"),
      "inexistente",
    );
    expect(
      screen.getByText("Nenhuma posição corresponde à busca."),
    ).toBeTruthy();
    expect(
      screen
        .getByRole("checkbox", { name: "Selecionar resultados visíveis" })
        .hasAttribute("disabled"),
    ).toBe(true);
  });

  it("closes the individual editor on success and keeps it open after a failed save", async () => {
    const onSave = vi
      .fn()
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    const user = userEvent.setup();
    render(
      <PortfolioClassificationList
        positions={[positions[0]]}
        saving={false}
        onSave={onSave}
        onSaveBulk={vi.fn().mockResolvedValue(true)}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: /Mostrar.*classifica/i }),
    );
    await user.click(screen.getByRole("button", { name: /Editar classifica/ }));
    await user.click(screen.getByRole("button", { name: /Salvar classifica/ }));
    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    expect(screen.queryByLabelText("Subclasse")).toBeNull();
    await user.click(screen.getByRole("button", { name: /Editar classifica/ }));
    await user.click(screen.getByRole("button", { name: /Salvar classifica/ }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText("Subclasse")).toBeTruthy();
  });

  it("submits class and subclass changes made in the individual editor", async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const user = userEvent.setup();
    render(
      <PortfolioClassificationList
        positions={[positions[0]]}
        saving={false}
        onSave={onSave}
        onSaveBulk={vi.fn().mockResolvedValue(true)}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: /Mostrar.*classifica/i }),
    );
    await user.click(screen.getByRole("button", { name: /Editar classifica/ }));
    await user.click(screen.getByRole("combobox", { name: "Classe" }));
    await user.click(await screen.findByRole("option", { name: "Fundos" }));
    await user.click(screen.getByLabelText("Subclasse"));
    fireEvent.change(
      screen.getByPlaceholderText("Digite para filtrar ou informar"),
      {
        target: { value: "Fundo alternativo" },
      },
    );

    await user.click(screen.getByRole("button", { name: /Salvar classifica/ }));

    await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
    const formData = onSave.mock.calls[0][1] as FormData;
    expect(formData.get("assetClass")).toBe("Fundos");
    expect(formData.get("subClass")).toBe("Fundo alternativo");
    expect(screen.queryByLabelText("Subclasse")).toBeNull();
  });
  it("toggles an individual position without changing other selections", async () => {
    const user = userEvent.setup();
    render(
      <PortfolioClassificationList
        positions={positions}
        saving={false}
        onSave={vi.fn().mockResolvedValue(true)}
        onSaveBulk={vi.fn().mockResolvedValue(true)}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: /Mostrar.*classifica/i }),
    );
    const checkbox = screen.getByRole("checkbox", {
      name: "Selecionar posição CDB",
    });
    await user.click(checkbox);
    expect(screen.getByText("3 posições · 1 selecionada")).toBeTruthy();
    await user.click(checkbox);
    expect(screen.getByText("3 posições")).toBeTruthy();
  });

  it("applies a selected class without changing geography", async () => {
    const onSaveBulk = vi.fn().mockResolvedValue(true);
    const user = userEvent.setup();
    render(
      <PortfolioClassificationList
        positions={positions}
        saving={false}
        onSave={vi.fn().mockResolvedValue(true)}
        onSaveBulk={onSaveBulk}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: /Mostrar.*classifica/i }),
    );
    await user.click(
      screen.getByRole("checkbox", { name: "Selecionar resultados visíveis" }),
    );
    await user.click(screen.getByRole("checkbox", { name: "Aplicar classe" }));
    await user.click(screen.getByRole("combobox", { name: "Classe em lote" }));
    await user.click(
      await screen.findByRole("option", { name: "Renda variável" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Aplicar aos selecionados" }),
    );
    await waitFor(() => expect(onSaveBulk).toHaveBeenCalledOnce());
    expect(onSaveBulk).toHaveBeenCalledWith({
      positionIds: positions.map((position) => position.id),
      assetClass: "Renda variável",
    });
  });
});

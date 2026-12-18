// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    value: () => {},
  });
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
});

import { ManualPositionManager } from "@/app/(private)/portfolio/_components/manual-position-manager";

const row = {
  id: "0fefb48f-b6d9-4b8e-890d-95fe4fe7b305",
  source: "MANUAL",
  product: "ETF internacional",
  indexer: null,
  issuedAt: null,
  maturityAt: null,
  assetCode: "VT",
  institution: "Corretora",
  quantity: "2",
  unitPrice: "50",
  totalValue: "120",
  reportedTotalValue: "100",
  currency: "USD",
  valueBasis: "unit_price" as const,
  informationalCdiPercentage: "100.0000",
  positionDate: "2026-09-20",
  convertedValueBrl: "120",
  conversionDate: "2026-09-19",
  duplicateAssetCode: true,
  classification: {
    assetClass: "Renda variável",
    subClass: "ETF de ações",
    geography: "Exterior",
  },
};
const emptyRow = {
  ...row,
  id: "22d22f4a-6605-4a7d-8d6e-427dbe593ea3",
  product: "Fundo de índice",
  assetCode: null,
  institution: null,
  currency: undefined,
  valueBasis: undefined,
  unitPrice: null,
  totalValue: null,
  reportedTotalValue: null,
  positionDate: undefined,
  convertedValueBrl: null,
  conversionDate: null,
  duplicateAssetCode: false,
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const submit = () => {
  const form = screen.getByRole("dialog").querySelector("form");
  if (!form) throw new Error("form missing");
  fireEvent.submit(form);
};
const expandManualPositions = () => {
  const trigger = screen.getByRole("button", {
    name: /posições manuais cadastradas/,
  });
  if (trigger.getAttribute("aria-expanded") !== "true") {
    fireEvent.click(trigger);
  }
};
const choose = async (
  user: ReturnType<typeof userEvent.setup>,
  label: string,
  optionName: RegExp,
) => {
  await user.click(screen.getByRole("combobox", { name: label }));
  await user.click(await screen.findByRole("option", { name: optionName }));
};
const jsonResponse = (ok = true, body: unknown = {}) => ({
  ok,
  json: async () => body,
});

describe("ManualPositionManager", () => {
  it("shows the saved CDI percentage as informational context for a manual CDB", () => {
    render(<ManualPositionManager positions={[{ ...row, product: "CDB" }]} />);
    expandManualPositions();
    expect(
      screen.getByText(
        "Premissa informativa: 100% do CDI. Não usada para calcular rendimento.",
      ),
    ).toBeTruthy();
  });

  it("does not show a CDI premise when a manual position has none saved", () => {
    render(
      <ManualPositionManager
        positions={[
          { ...row, product: "CDB", informationalCdiPercentage: null },
        ]}
      />,
    );
    expandManualPositions();
    expect(screen.queryByText(/Premissa informativa/)).toBeNull();
  });

  it("opens the existing form when a page-level position shortcut is activated", () => {
    render(<ManualPositionManager positions={[]} />);
    fireEvent(window, new Event("portfolio:manual-position:create"));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByLabelText("Nome do investimento")).toBeTruthy();
  });

  it("exposes only the manual-entry dialog when embedded in the Dashboard", () => {
    const { container } = render(
      <ManualPositionManager positions={[]} entryOnly />,
    );
    expect(container.querySelector("#manual-positions")).toBeNull();
    fireEvent(window, new Event("portfolio:manual-position:create"));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByLabelText("Nome do investimento")).toBeTruthy();
  });

  it("can keep position management while hiding its duplicate create action", () => {
    render(<ManualPositionManager positions={[]} showCreateButton={false} />);

    expect(
      screen.queryByRole("button", { name: "Adicionar posição" }),
    ).toBeNull();
    fireEvent(window, new Event("portfolio:manual-position:create"));
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("opens only the form in the Carteira position-table integration", () => {
    render(<ManualPositionManager positions={[row]} managementOnly />);
    expect(
      screen.queryByRole("button", { name: "Adicionar posição" }),
    ).toBeNull();
    act(() => {
      window.dispatchEvent(new Event("portfolio:manual-position:create"));
    });
    expect(
      screen.getByRole("dialog", { name: "Adicionar posição manual" }),
    ).toBeTruthy();
  });

  it("opens the form from the manual-position Dashboard deep link", () => {
    window.history.replaceState({}, "", "/carteira#manual-positions");
    render(<ManualPositionManager positions={[]} />);
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByLabelText("Nome do investimento")).toBeTruthy();
    window.history.replaceState({}, "", "/");
  });

  it("responds to table edit and remove events for the matching position", () => {
    render(<ManualPositionManager positions={[row]} />);

    fireEvent(
      window,
      new CustomEvent("portfolio:manual-position:edit", {
        detail: { id: row.id },
      }),
    );
    expect(screen.getByLabelText("Nome do investimento")).toHaveProperty(
      "value",
      row.product,
    );
    fireEvent.keyDown(document, { key: "Escape" });

    fireEvent(
      window,
      new CustomEvent("portfolio:manual-position:remove", {
        detail: { id: row.id },
      }),
    );
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(screen.getByText(/A posi/)).toBeTruthy();
  });

  it("ignores table edit and remove events for unknown positions", () => {
    render(<ManualPositionManager positions={[row]} />);

    fireEvent(
      window,
      new CustomEvent("portfolio:manual-position:edit", {
        detail: { id: "unknown-position" },
      }),
    );
    fireEvent(
      window,
      new CustomEvent("portfolio:manual-position:remove", {
        detail: { id: "unknown-position" },
      }),
    );

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("opens only the short registration form with BRL and today's date", () => {
    render(<ManualPositionManager positions={[]} />);
    fireEvent.click(screen.getByRole("button", { name: /adicionar posição/i }));
    expect(screen.getByRole("dialog").className).toContain("sm:max-w-2xl");
    expect(screen.getByRole("dialog").className).toContain("overflow-y-auto");
    expect(screen.getByLabelText("Nome do investimento")).toBeTruthy();
    expect(screen.getByLabelText("Tipo de investimento")).toBeTruthy();
    expect(screen.getByLabelText("Quanto vale no total?")).toBeTruthy();
    expect(screen.getByLabelText("Moeda").textContent).toContain("BRL");
    expect(screen.queryByText("Mais detalhes")).toBeNull();
    for (const label of [
      "Subclasse",
      "Geografia",
      "Quantidade",
      "Forma de informar o valor",
      /Ticker/,
      /Instituição/,
    ]) {
      expect(screen.queryByLabelText(label)).toBeNull();
    }
    const date = screen.getByLabelText("Data desse valor") as HTMLInputElement;
    expect(date.value).toBe(new Date().toLocaleDateString("pt-BR"));
    expect(screen.queryByRole("alert")).toBeNull();
    submit();
    expect(screen.getByRole("alert").textContent).toContain("Selecione o tipo");
    expect(screen.queryByText(/informe a conversão em Editar/)).toBeNull();
  });

  it("keeps editing details keyboard-focusable and reveals invalid fields", async () => {
    const user = userEvent.setup();
    render(
      <ManualPositionManager
        positions={[
          { ...row, currency: "BRL", quantity: "1", valueBasis: "total_value" },
        ]}
      />,
    );
    expandManualPositions();
    await user.click(
      screen.getByRole("button", { name: "Editar ETF internacional" }),
    );
    const summary = screen.getByText("Mais detalhes").closest("summary");
    if (!summary) throw new Error("summary missing");
    summary.focus();
    expect(document.activeElement).toBe(summary);
    await user.click(summary);
    const quantity = screen.getByLabelText("Quantidade");
    fireEvent.change(quantity, { target: { value: "" } });
    await user.click(summary);
    expect(summary.closest("details")).toHaveProperty("open", false);
    fireEvent.invalid(quantity);
    expect(summary.closest("details")).toHaveProperty("open", true);
  });

  it("finds types without accents, selects by keyboard, and closes search before the form", async () => {
    const user = userEvent.setup();
    render(<ManualPositionManager positions={[]} />);
    await user.click(screen.getByRole("button", { name: "Adicionar posição" }));
    const trigger = screen.getByRole("combobox", {
      name: "Tipo de investimento",
    });
    trigger.focus();
    await user.keyboard("{Enter}");
    let input = screen.getByRole("combobox", {
      name: "Buscar tipo de investimento",
    });
    await user.type(input, "acao");
    expect(
      screen.getByRole("option", { name: "Ação brasileira" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("option", { name: "Ação estrangeira" }),
    ).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(
      screen.getByRole("dialog", { name: "Adicionar posição manual" }),
    ).toBeTruthy();
    expect(document.activeElement).toBe(trigger);
    await user.keyboard("{Enter}");
    input = screen.getByRole("combobox", {
      name: "Buscar tipo de investimento",
    });
    await user.type(input, "fii");
    await user.keyboard("{ArrowDown}{Enter}");
    expect(trigger.textContent).toContain("Fundo imobiliário (FII)");
    expect(document.activeElement).toBe(trigger);
  });

  it("closes the form through its cancel action", () => {
    render(<ManualPositionManager positions={[]} />);
    fireEvent.click(screen.getByRole("button", { name: /adicionar posição/i }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("creates a BRL total-value position and clears empty optional fields", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse());
    vi.stubGlobal("fetch", fetchMock);
    render(<ManualPositionManager positions={[]} />);
    fireEvent.click(screen.getByRole("button", { name: /adicionar posição/i }));
    fireEvent.change(screen.getByLabelText("Nome do investimento"), {
      target: { value: "CDB de teste" },
    });
    await choose(user, "Tipo de investimento", /^CDB$/);
    fireEvent.change(screen.getByLabelText("Quanto vale no total?"), {
      target: { value: "546444" },
    });
    expect(
      (screen.getByLabelText("Quanto vale no total?") as HTMLInputElement)
        .value,
    ).toBe("R$ 5.464,44");
    fireEvent.change(screen.getByLabelText("Data desse valor"), {
      target: { value: "20/09/2026" },
    });
    submit();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/positions/manual",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          product: "CDB de teste",
          assetClass: "Renda fixa",
          subClass: "CDB",
          geography: null,
          assetCode: null,
          institution: null,
          quantity: 1,
          currency: "BRL",
          valueBasis: "total_value",
          unitPrice: null,
          totalValue: 5464.44,
          positionDate: "2026-09-20",
          convertedValueBrl: null,
          conversionDate: null,
        }),
      }),
    );
    expect(toast.success).toHaveBeenCalledWith("Posição adicionada.");
  });

  it("links only to the saved position id returned by a successful create", async () => {
    const user = userEvent.setup();
    const id = "00000000-0000-4000-8000-000000000735";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ message: "Falha de teste." }, { status: 422 }),
      )
      .mockResolvedValueOnce(
        Response.json({ position: { id } }, { status: 201 }),
      );
    vi.stubGlobal("fetch", fetchMock);
    render(<ManualPositionManager positions={[]} />);
    await user.click(
      screen.getByRole("button", { name: /adicionar posição/i }),
    );
    await user.type(
      screen.getByLabelText("Nome do investimento"),
      "CDB fictício",
    );
    await choose(user, "Tipo de investimento", /^CDB$/);
    await user.type(screen.getByLabelText("Quanto vale no total?"), "12000");

    submit();
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Falha de teste."),
    );
    expect(toast.success).not.toHaveBeenCalled();
    expect(
      (screen.getByLabelText("Nome do investimento") as HTMLInputElement).value,
    ).toBe("CDB fictício");

    submit();
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [message, options] = toast.success.mock.calls[0];
    expect(message).toBe("Posição adicionada.");
    render(options.action);
    expect(
      screen.getByRole("link", { name: "Ver posição" }).getAttribute("href"),
    ).toBe(`/carteira?view=positions&position=${id}`);
  });

  it.each([
    ["nulo", null],
    ["texto", "posição salva"],
    ["sem objeto da posição", { id: "00000000-0000-4000-8000-000000000735" }],
    ["posição nula", { position: null }],
    ["sem identificador", { position: { product: "CDB" } }],
    ["identificador numérico", { position: { id: 123 } }],
    ["identificador inválido", { position: { id: "não é uuid" } }],
  ])(
    "preserves save confirmation without a position link when the response is %s",
    async (_case, response) => {
      const user = userEvent.setup();
      const fetchMock = vi
        .fn()
        .mockResolvedValue(Response.json(response, { status: 201 }));
      vi.stubGlobal("fetch", fetchMock);
      render(<ManualPositionManager positions={[]} />);
      await user.click(
        screen.getByRole("button", { name: /adicionar posição/i }),
      );
      await user.type(
        screen.getByLabelText("Nome do investimento"),
        "CDB fictício",
      );
      await choose(user, "Tipo de investimento", /^CDB$/);
      await user.type(screen.getByLabelText("Quanto vale no total?"), "12000");

      submit();
      await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
      expect(toast.success.mock.calls[0]).toEqual(["Posição adicionada."]);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(toast.error).not.toHaveBeenCalled();
    },
  );

  it("creates a foreign balance with an explicit currency and no guessed conversion", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse());
    vi.stubGlobal("fetch", fetchMock);
    render(<ManualPositionManager positions={[]} />);
    await user.click(
      screen.getByRole("button", { name: /adicionar posição/i }),
    );
    fireEvent.change(screen.getByLabelText("Nome do investimento"), {
      target: { value: "Vanguard S&P 500 ETF" },
    });
    await choose(user, "Tipo de investimento", /ETF de ações no exterior/);
    await choose(user, "Moeda", /USD/);
    expect(screen.getByText(/informe a conversão em Editar/)).toBeTruthy();
    expect(screen.queryByLabelText(/Valor convertido/)).toBeNull();
    expect(screen.queryByText("Mais detalhes")).toBeNull();
    const total = screen.getByLabelText(
      "Quanto vale no total?",
    ) as HTMLInputElement;
    fireEvent.change(total, { target: { value: "5000" } });
    expect(total.value).toBe("US$ 50,00");
    fireEvent.change(screen.getByLabelText("Data desse valor"), {
      target: { value: "20/09/2026" },
    });
    submit();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(payload).toMatchObject({
      assetClass: "Renda variável",
      subClass: "ETF de ações",
      geography: "Exterior",
      product: "Vanguard S&P 500 ETF",
      assetCode: null,
      institution: null,
      quantity: 1,
      currency: "USD",
      valueBasis: "total_value",
      unitPrice: null,
      totalValue: 50,
      convertedValueBrl: null,
      conversionDate: null,
    });
  });

  it.each([
    ["Ação brasileira", "Renda variável", "Ação", "Brasil"],
    ["Fundo imobiliário (FII)", "Renda variável", "FII", null],
    ["Outro", "Outros", null, null],
  ])(
    "maps %s directly to the existing classification",
    async (label, assetClass, subClass, geography) => {
      const user = userEvent.setup();
      const fetchMock = vi.fn().mockResolvedValue(jsonResponse());
      vi.stubGlobal("fetch", fetchMock);
      render(<ManualPositionManager positions={[]} />);
      await user.click(
        screen.getByRole("button", { name: /adicionar posição/i }),
      );
      fireEvent.change(screen.getByLabelText("Nome do investimento"), {
        target: { value: "Investimento fictício" },
      });
      await user.click(screen.getByLabelText("Tipo de investimento"));
      expect(
        screen.queryByRole("option", { name: "Renda variável" }),
      ).toBeNull();
      await user.click(screen.getByRole("option", { name: label }));
      fireEvent.change(screen.getByLabelText("Quanto vale no total?"), {
        target: { value: "10000" },
      });
      submit();
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
        assetClass,
        subClass,
        geography,
        currency: "BRL",
        totalValue: 100,
        quantity: 1,
      });
    },
  );

  it("prepopulates and updates an existing manual position without a creation link", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ position: { id: row.id } }));
    vi.stubGlobal("fetch", fetchMock);
    render(<ManualPositionManager positions={[row]} />);
    expandManualPositions();
    fireEvent.click(
      screen.getByRole("button", { name: "Editar ETF internacional" }),
    );
    expect(
      (screen.getByLabelText("Nome do investimento") as HTMLInputElement).value,
    ).toBe("ETF internacional");
    expect(
      (
        screen.getByLabelText(
          "Valor convertido para BRL (opcional)",
        ) as HTMLInputElement
      ).value,
    ).toBe("R$ 120,00");
    submit();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls[0][1].method).toBe("PATCH");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      id: row.id,
      assetClass: row.classification.assetClass,
      subClass: row.classification.subClass,
      geography: row.classification.geography,
      assetCode: row.assetCode,
      institution: row.institution,
      quantity: 2,
      currency: row.currency,
      valueBasis: row.valueBasis,
      unitPrice: 50,
      totalValue: null,
      convertedValueBrl: 120,
      conversionDate: row.conversionDate,
    });
    expect(toast.success.mock.calls.at(-1)).toEqual(["Posição atualizada."]);
  });

  it("updates classification and valuation details on an existing foreign position", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse());
    vi.stubGlobal("fetch", fetchMock);
    render(<ManualPositionManager positions={[row]} />);
    expandManualPositions();
    await user.click(
      screen.getByRole("button", { name: "Editar ETF internacional" }),
    );
    await choose(user, "Tipo de investimento", /^Renda fixa$/);
    expect(screen.getByLabelText("Subclasse").textContent).not.toContain(
      "ETF de ações",
    );
    await user.click(screen.getByLabelText("Subclasse"));
    fireEvent.change(
      screen.getByPlaceholderText("Digite para filtrar ou informar"),
      {
        target: { value: "ETF de renda fixa" },
      },
    );
    await user.click(screen.getByRole("option", { name: "ETF de renda fixa" }));
    await choose(user, "Geografia", /Global/);
    fireEvent.change(screen.getByLabelText("Ticker ou código (opcional)"), {
      target: { value: "BOND" },
    });
    fireEvent.change(screen.getByLabelText("Instituição (opcional)"), {
      target: { value: "Corretora fictícia" },
    });
    fireEvent.change(screen.getByLabelText("Quantidade"), {
      target: { value: "3" },
    });
    await choose(user, "Forma de informar o valor", /Valor total/);
    await choose(user, "Forma de informar o valor", /Preço por unidade/);
    fireEvent.change(screen.getByLabelText("Preço por unidade (USD)"), {
      target: { value: "7500" },
    });
    expect(screen.getByRole("status").textContent).toBe(
      "Total calculado (aprox.): US$ 225,00",
    );
    fireEvent.change(
      screen.getByLabelText("Valor convertido para BRL (opcional)"),
      {
        target: { value: "112500" },
      },
    );
    fireEvent.change(screen.getByLabelText("Data da conversão"), {
      target: { value: "22/09/2026" },
    });
    submit();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls[0][1].method).toBe("PATCH");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      id: row.id,
      assetClass: "Renda fixa",
      subClass: "ETF de renda fixa",
      geography: "Global",
      assetCode: "BOND",
      institution: "Corretora fictícia",
      quantity: 3,
      currency: "USD",
      valueBasis: "unit_price",
      unitPrice: 75,
      totalValue: null,
      convertedValueBrl: 1125,
      conversionDate: "2026-09-22",
    });
  });

  it.each([
    ["BRL", "1", false],
    ["BRL", "2", true],
    ["USD", "1", true],
  ] as const)(
    "sets the initial details disclosure for %s total value with %s units",
    (currency, quantity, expectedOpen) => {
      render(
        <ManualPositionManager
          positions={[
            { ...row, currency, quantity, valueBasis: "total_value" },
          ]}
        />,
      );
      expandManualPositions();
      fireEvent.click(
        screen.getByRole("button", { name: "Editar ETF internacional" }),
      );
      expect(
        screen.getByText("Mais detalhes").closest("details"),
      ).toHaveProperty("open", expectedOpen);
      const amountLabel =
        currency === "BRL"
          ? "Quanto vale no total?"
          : "Quanto vale no total? (USD)";
      expect(screen.getByLabelText(amountLabel)).toHaveProperty(
        "value",
        currency === "BRL" ? "R$ 100,00" : "US$ 100,00",
      );
    },
  );

  it("formats the manual amount using the selected EUR currency", () => {
    render(<ManualPositionManager positions={[{ ...row, currency: "EUR" }]} />);
    expandManualPositions();
    fireEvent.click(
      screen.getByRole("button", { name: "Editar ETF internacional" }),
    );
    expect(
      (screen.getByLabelText("Preço por unidade (EUR)") as HTMLInputElement)
        .value,
    ).toBe("€ 50,00");
  });

  it("preserves an unlisted currency code while formatting manual amounts", () => {
    render(<ManualPositionManager positions={[{ ...row, currency: "JPY" }]} />);
    expandManualPositions();
    fireEvent.click(
      screen.getByRole("button", { name: "Editar ETF internacional" }),
    );
    const amount = screen.getByLabelText(
      "Preço por unidade (JPY)",
    ) as HTMLInputElement;
    expect(amount.value).toBe("JPY 50,00");
    expect(screen.getByLabelText("Moeda").textContent).toContain("JPY");
    fireEvent.change(amount, { target: { value: "" } });
    expect(amount.value).toBe("");
    fireEvent.change(amount, { target: { value: "123456" } });
    expect(amount.value).toBe("JPY 1.234,56");
  });

  it("opens manual positions with missing classification metadata as unclassified", () => {
    const unclassified = {
      ...row,
      classification: { assetClass: null, subClass: null, geography: null },
    };
    render(<ManualPositionManager positions={[unclassified]} />);
    expandManualPositions();
    fireEvent.click(
      screen.getByRole("button", { name: "Editar ETF internacional" }),
    );
    expect(screen.getByLabelText("Tipo de investimento").textContent).toContain(
      "Selecione um tipo",
    );
    expect(screen.getByLabelText("Geografia").textContent).toContain(
      "Não informado",
    );
  });

  it("uses fallback values when optional manual position fields are absent", async () => {
    render(<ManualPositionManager positions={[emptyRow]} />);
    expandManualPositions();
    fireEvent.click(
      screen.getByRole("button", { name: "Editar Fundo de índice" }),
    );
    expect(
      (screen.getByLabelText("Ticker ou código (opcional)") as HTMLInputElement)
        .value,
    ).toBe("");
    expect(screen.getByLabelText("Moeda").textContent).toContain("BRL");
    expect(
      (screen.getByLabelText("Quanto vale no total?") as HTMLInputElement)
        .value,
    ).toBe("");
  });

  it("shows API messages and a fallback for non-Error failures", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(false, { message: "Dados inválidos." }),
      )
      .mockRejectedValueOnce("offline");
    vi.stubGlobal("fetch", fetchMock);
    render(<ManualPositionManager positions={[]} />);
    fireEvent.click(screen.getByRole("button", { name: /adicionar posição/i }));
    fireEvent.change(screen.getByLabelText("Nome do investimento"), {
      target: { value: "ETF" },
    });
    await choose(user, "Tipo de investimento", /ETF de ações no exterior/);
    fireEvent.change(screen.getByLabelText("Quanto vale no total?"), {
      target: { value: "10000" },
    });
    fireEvent.change(screen.getByLabelText("Data desse valor"), {
      target: { value: "20/09/2026" },
    });
    submit();
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Dados inválidos."),
    );
    expect(screen.queryByRole("alert")).toBeNull();
    submit();
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Não foi possível salvar a posição.",
      ),
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("removes a position only after confirmation and handles API failures", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse())
      .mockResolvedValueOnce(
        jsonResponse(false, { message: "Exclusão recusada." }),
      )
      .mockRejectedValueOnce(new Error("Falha interna"))
      .mockRejectedValueOnce("offline");
    vi.stubGlobal("fetch", fetchMock);
    render(<ManualPositionManager positions={[row]} />);
    expandManualPositions();
    const remove = () =>
      fireEvent.click(
        screen.getByRole("button", { name: "Remover ETF internacional" }),
      );
    const confirmRemoval = () =>
      fireEvent.click(screen.getByRole("button", { name: "Remover posição" }));
    const cancelRemoval = () =>
      fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    remove();
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    cancelRemoval();
    expect(fetchMock).not.toHaveBeenCalled();
    remove();
    confirmRemoval();
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Posição removida."),
    );
    remove();
    confirmRemoval();
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Exclusão recusada."),
    );
    cancelRemoval();
    remove();
    confirmRemoval();
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Não foi possível remover a posição.",
      ),
    );
    cancelRemoval();
    remove();
    confirmRemoval();
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Não foi possível remover a posição.",
      ),
    );
    cancelRemoval();
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("prevents duplicate removal requests while deletion is pending", async () => {
    let resolveResponse!: (value: ReturnType<typeof jsonResponse>) => void;
    const pendingResponse = new Promise<ReturnType<typeof jsonResponse>>(
      (resolve) => {
        resolveResponse = resolve;
      },
    );
    const fetchMock = vi.fn().mockReturnValue(pendingResponse);
    vi.stubGlobal("fetch", fetchMock);
    render(<ManualPositionManager positions={[row]} />);
    const removeButton = screen.getByRole("button", {
      name: "Remover ETF internacional",
    });

    fireEvent.click(removeButton);
    fireEvent.click(screen.getByRole("button", { name: "Remover posição" }));

    expect(removeButton).toHaveProperty("disabled", true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    resolveResponse(jsonResponse());
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(removeButton).toHaveProperty("disabled", false);
  });

  it("renders duplicate codes, source, conversion and valuation dates", () => {
    render(
      <ManualPositionManager
        positions={[
          row,
          emptyRow,
          { ...emptyRow, id: "imported", source: "B3" },
        ]}
      />,
    );
    expect(
      screen.getByRole("button", {
        name: /posições manuais cadastradas/,
        expanded: true,
      }),
    ).toBeTruthy();
    expect(
      screen.getByText(/Código repetido em outra posição manual/),
    ).toBeTruthy();
    expandManualPositions();
    expect(screen.getAllByText("Manual")).toHaveLength(2);
    expect(
      screen.getByText(/Código repetido em outra posição manual/),
    ).toBeTruthy();
    expect(screen.getByText(/valor de/)).toBeTruthy();
    expect(screen.getByText(/valor não informado/)).toBeTruthy();
    expect(screen.queryByText("Nenhuma posição manual cadastrada.")).toBeNull();
  });

  it("uses the singular unit label for a position with one unit", () => {
    render(<ManualPositionManager positions={[{ ...row, quantity: "1" }]} />);
    expandManualPositions();

    expect(screen.getByText(/1 unidade/)).toBeTruthy();
    expect(screen.queryByText(/1 unidades/)).toBeNull();
  });

  it("shows the saved portfolio class beside a manual position", () => {
    const classifiedPosition = {
      ...row,
      classification: {
        assetClass: "Fundos",
        subClass: null,
        geography: null,
      },
    };
    render(<ManualPositionManager positions={[classifiedPosition]} />);
    expandManualPositions();
    expect(screen.getByText("Fundos")).toBeTruthy();
  });

  it("uses the catalog color for fixed income and neutral colors for broad classes", () => {
    const fixedIncome = {
      ...row,
      classification: {
        assetClass: "Renda fixa",
        subClass: null,
        geography: null,
      },
    };
    const broadClasses = {
      ...emptyRow,
      classification: {
        assetClass: "Renda variável",
        subClass: "ETF de ações",
        geography: "Exterior",
      },
    };
    render(<ManualPositionManager positions={[fixedIncome, broadClasses]} />);
    expandManualPositions();

    const fixedIncomeBadge = screen.getByText("Renda fixa");
    expect(fixedIncomeBadge.getAttribute("style")).toContain(
      "--asset-class-fixed-income",
    );
    expect(
      fixedIncomeBadge.querySelector("span")?.getAttribute("style"),
    ).toContain("--asset-class-fixed-income");

    const broadClassBadge = screen.getByText(/Renda vari/);
    expect(broadClassBadge.getAttribute("style")).toBeNull();
    expect(
      broadClassBadge.querySelector("span")?.getAttribute("style"),
    ).toContain("--asset-class-neutral");
  });

  it("uses fallback currency and conversion text when value metadata is partial", () => {
    const currencyFallback = { ...emptyRow, reportedTotalValue: "50" };
    const missingConversionDate = {
      ...row,
      conversionDate: null,
    };
    render(
      <ManualPositionManager
        positions={[currencyFallback, missingConversionDate]}
      />,
    );
    expandManualPositions();
    expect(screen.getByText(/50 BRL/)).toBeTruthy();
    expect(screen.getByText(/conversão em data não informada/)).toBeTruthy();
  });
});

// @vitest-environment jsdom
import {
  cleanup,
  render as rtlRender,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

import { PortfolioAllocation } from "@/app/(private)/portfolio/_components/portfolio-allocation";
import { QueryClientWrapper } from "../../../../utils/query-client-wrapper";
import {
  getPortfolioConcentration,
  type ConcentrationDimension,
} from "@/lib/portfolio-concentration";

const render = (ui: Parameters<typeof rtlRender>[0]) =>
  rtlRender(ui, { wrapper: QueryClientWrapper });

const pointerCaptureMethods = [
  "hasPointerCapture",
  "setPointerCapture",
  "releasePointerCapture",
  "scrollIntoView",
] as const;
const originalPointerCaptureMethods = new Map(
  pointerCaptureMethods.map((method) => [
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

const positions = [
  {
    id: "b8b74f5e-784e-4ef6-aa9e-3ad9b330ca1a",
    product: "CDB",
    institution: "Banco Exemplo",
    estimatedValue: 1000,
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
    classification: {
      assetClass: "Renda variável",
      subClass: "FII",
      geography: "Brasil",
    },
    classificationSource: "manual",
  },
  {
    id: "e05c0a4d-ace8-49ae-a670-74723a9ff983",
    product: "CDB adicional",
    institution: "Banco Exemplo",
    totalValue: "300",
    classification: {
      assetClass: "Renda fixa",
      subClass: "CDB pós-fixado",
      geography: null,
    },
    classificationSource: "inferred",
  },
  {
    id: "caa441ed-36f4-4c66-ade6-a9152c17bdab",
    product: "Produto sem valor",
    institution: null,
    estimatedValue: null,
    totalValue: null,
    classification: { assetClass: null, subClass: null, geography: null },
    classificationSource: "unclassified",
  },
];

const response = (body: unknown, ok = true) => {
  const value = body as {
    positions?: Parameters<typeof getPortfolioConcentration>[0];
  };
  const dimensions: ConcentrationDimension[] = [
    "asset",
    "assetClass",
    "subClass",
    "geography",
  ];
  const concentrations = value.positions
    ? Object.fromEntries(
        dimensions.map((dimension) => [
          dimension,
          getPortfolioConcentration(value.positions!, dimension),
        ]),
      )
    : undefined;
  return {
    ok,
    json: async () =>
      concentrations
        ? {
            ...value,
            concentrations,
            classDistribution: concentrations.assetClass,
          }
        : body,
  };
};

describe("PortfolioAllocation", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    for (const [method, descriptor] of originalPointerCaptureMethods) {
      if (descriptor)
        Object.defineProperty(Element.prototype, method, descriptor);
      else
        delete (
          Element.prototype as Partial<
            Record<(typeof pointerCaptureMethods)[number], unknown>
          >
        )[method];
    }
    toast.success.mockReset();
    toast.error.mockReset();
  });

  it("opens directly to missing classes without duplicating Strategy", async () => {
    const etf = {
      ...positions[1],
      product: "ETF internacional",
      classification: {
        assetClass: "ETF",
        subClass: "ETF",
        geography: "Exterior",
      },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        response({
          positions: [...positions, etf],
          targetPercentages: { ETF: 50 },
        }),
      ),
    );
    const user = userEvent.setup();
    render(<PortfolioAllocation reviewMissingClass />);

    expect(await screen.findByText("Produto sem valor")).toBeTruthy();
    expect(screen.queryByText("ETF internacional")).toBeNull();
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByText("Base analisada")).toBeNull();
    expect(screen.queryByRole("button", { name: "Editar metas" })).toBeNull();
    await user.click(
      screen.getByRole("checkbox", { name: "Só posições sem classe" }),
    );
    expect(screen.getByText("ETF internacional")).toBeTruthy();
  });

  it("keeps empty allocation usable when an older response omits its summary", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ positions: [] }),
      }),
    );
    render(<PortfolioAllocation />);

    expect(
      await screen.findByText("Adicione posições para começar a classificar."),
    ).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("renders unclassified current positions when an older response omits summaries", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ positions: [positions[3]] }),
      }),
    );
    render(<PortfolioAllocation />);

    expect(
      await screen.findByRole("button", { name: /Mostrar.*classifica/i }),
    ).toBeTruthy();
  });

  it("treats invalid imported values as unavailable", async () => {
    const invalid = {
      ...positions[3],
      estimatedValue: Number.NaN,
      totalValue: "invalid",
    };
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        response({
          positions: [
            invalid,
            {
              ...positions[3],
              id: "f67b4ad9-b053-422f-bb05-22f7a9fdb8e8",
              totalValue: "invalid",
            },
          ],
        }),
      ),
    );
    render(<PortfolioAllocation />);
    await userEvent
      .setup()
      .click(
        await screen.findByRole("button", { name: /Mostrar.*classifica/i }),
      );
    expect(await screen.findAllByText("Sem valor atual")).toHaveLength(2);
  });
  it("reloads when another portfolio import is confirmed", async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ positions: [] }));
    vi.stubGlobal("fetch", fetchMock);
    render(<PortfolioAllocation />);
    await screen.findByText("Adicione posições para começar a classificar.");

    window.dispatchEvent(new Event("portfolio:updated"));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });
  it("shows an empty portfolio state", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(response({ positions: [] })),
    );
    render(<PortfolioAllocation />);
    expect(
      await screen.findByText("Adicione posições para começar a classificar."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Definir metas" })).toBeNull();
  });

  it("shows a load error and allows retry", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        response({ message: "Alocação indisponível pela API." }, false),
      )
      .mockResolvedValueOnce(response({ positions: [] }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<PortfolioAllocation />);
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Alocação indisponível pela API.",
    );
    await user.click(
      await screen.findByRole("button", { name: "Tentar novamente" }),
    );
    expect(
      await screen.findByText("Adicione posições para começar a classificar."),
    ).toBeTruthy();
  });

  it("uses a fixed inline fallback for network errors while loading", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("private transport detail"))
      .mockResolvedValueOnce(response({ positions: [] }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<PortfolioAllocation />);

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Não foi possível carregar as posições.",
    );
    expect(screen.queryByText("private transport detail")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(
      await screen.findByText("Adicione posições para começar a classificar."),
    ).toBeTruthy();
  });

  it("saves a manual classification and reloads the current positions", async () => {
    const savedPositions = [
      {
        ...positions[0],
        classification: { ...positions[0].classification, geography: "Brasil" },
        classificationSource: "manual",
      },
    ];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response({ positions: [positions[0]] }))
      .mockResolvedValueOnce(response({ message: "Classificação atualizada." }))
      .mockResolvedValueOnce(response({ positions: savedPositions }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<PortfolioAllocation />);
    await userEvent
      .setup()
      .click(
        await screen.findByRole("button", { name: /Mostrar.*classifica/i }),
      );

    await user.click(
      await screen.findByRole("button", { name: "Editar classificação" }),
    );
    await user.click(screen.getByRole("combobox", { name: "Geografia" }));
    await user.click(
      await screen.findByRole("option", {
        name: "Brasil",
      }),
    );
    await user.click(
      screen.getByRole("button", { name: "Salvar classificação" }),
    );

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Classificação atualizada."),
    );
    expect(fetchMock.mock.calls[1][1]).toMatchObject({
      method: "PATCH",
      body: JSON.stringify({
        positionId: positions[0].id,
        assetClass: "Renda fixa",
        subClass: "CDB pós-fixado",
        geography: "Brasil",
      }),
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
  });

  it("uses a safe toast when saving a classification rejects at the network", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response({ positions: [positions[0]] }))
      .mockRejectedValueOnce(new Error("private transport detail"));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<PortfolioAllocation />);
    await user.click(
      await screen.findByRole("button", { name: /Mostrar.*classifica/i }),
    );
    await user.click(
      await screen.findByRole("button", { name: /Editar classifica/i }),
    );
    await user.click(
      screen.getByRole("button", { name: /Salvar classifica/i }),
    );

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Não foi possível salvar a classificação.",
      ),
    );
    expect(screen.queryByText("private transport detail")).toBeNull();
    expect(screen.getByLabelText("Subclasse")).toBeTruthy();
  });

  it("allows confirming a fully unknown classification", async () => {
    let finishSave:
      | ((value: { ok: boolean; json: () => Promise<unknown> }) => void)
      | undefined;
    const pendingSave = new Promise<{
      ok: boolean;
      json: () => Promise<unknown>;
    }>((resolve) => {
      finishSave = resolve;
    });
    const unclassified = { ...positions[3], totalValue: "250" };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response({ positions: [unclassified] }))
      .mockReturnValueOnce(pendingSave)
      .mockResolvedValueOnce(response({ positions: [unclassified] }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<PortfolioAllocation />);
    await userEvent
      .setup()
      .click(
        await screen.findByRole("button", { name: /Mostrar.*classifica/i }),
      );

    await user.click(
      await screen.findByRole("button", { name: "Editar classificação" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Salvar classificação" }),
    );
    expect(
      await screen
        .findByRole("button", { name: "Salvando…" })
        .then((button) => button.hasAttribute("disabled")),
    ).toBe(true);
    expect(fetchMock.mock.calls[1][1]).toMatchObject({
      body: JSON.stringify({
        positionId: unclassified.id,
        assetClass: null,
        subClass: null,
        geography: null,
      }),
    });
    finishSave?.(response({ message: "Classificação salva." }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
  });
  it("keeps the editor open and reports failed saves", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response({ positions: [positions[0]] }))
      .mockResolvedValueOnce(response({ message: "failed" }, false));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<PortfolioAllocation />);
    await userEvent
      .setup()
      .click(
        await screen.findByRole("button", { name: /Mostrar.*classifica/i }),
      );

    await user.click(
      await screen.findByRole("button", { name: "Editar classificação" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Salvar classificação" }),
    );
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("failed"));
    expect(screen.getByLabelText("Subclasse")).toBeTruthy();
  });

  it("searches, selects visible positions, and applies only checked bulk fields", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response({ positions }))
      .mockResolvedValueOnce(
        response({ count: 3, message: "Classificação em lote concluída." }),
      )
      .mockResolvedValueOnce(response({ positions }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<PortfolioAllocation />);
    await userEvent
      .setup()
      .click(
        await screen.findByRole("button", { name: /Mostrar.*classifica/i }),
      );

    const list = await screen.findByRole("group", {
      name: "Lista de posições",
    });
    expect(list.className).toContain("max-h-[55vh]");
    expect(list.className).toContain("overflow-y-auto");
    await user.click(
      screen.getByRole("checkbox", { name: "Selecionar resultados visíveis" }),
    );
    expect(screen.getByText("4 posições · 4 selecionadas")).toBeTruthy();

    await user.type(
      screen.getByLabelText("Buscar por produto ou instituição"),
      "Corretora Exemplo",
    );
    expect(screen.getByText("Selecionar resultados (1)")).toBeTruthy();
    expect(screen.getByText("4 posições · 4 selecionadas")).toBeTruthy();
    await user.click(
      screen.getByRole("checkbox", { name: "Selecionar resultados visíveis" }),
    );
    expect(screen.getByText("4 posições · 3 selecionadas")).toBeTruthy();
    expect(screen.queryByText("CDB pós-fixado")).toBeNull();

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

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(fetchMock.mock.calls[1][1]).toMatchObject({
      method: "PATCH",
      body: JSON.stringify({
        positionIds: [positions[0].id, positions[2].id, positions[3].id],
        geography: null,
      }),
    });
    expect(toast.success).toHaveBeenCalledWith(
      "Classificação em lote concluída.",
    );
  });

  it("explains when a search has no matching positions", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response({ positions })));
    const user = userEvent.setup();
    render(<PortfolioAllocation />);
    await userEvent
      .setup()
      .click(
        await screen.findByRole("button", { name: /Mostrar.*classifica/i }),
      );
    await user.type(
      await screen.findByLabelText("Buscar por produto ou instituição"),
      "inexistente",
    );
    expect(screen.getByText(/corresponde/)).toBeTruthy();
    expect(
      screen
        .getByRole("checkbox", { name: "Selecionar resultados visíveis" })
        .hasAttribute("disabled"),
    ).toBe(true);
  });

  it("uses the API message when a bulk edit applies to one position", async () => {
    const singlePosition = positions[0];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response({ positions: [singlePosition] }))
      .mockResolvedValueOnce(
        response({ count: 1, message: "Classificação individual salva." }),
      )
      .mockResolvedValueOnce(response({ positions: [singlePosition] }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    render(<PortfolioAllocation />);
    await userEvent
      .setup()
      .click(
        await screen.findByRole("button", { name: /Mostrar.*classifica/i }),
      );

    await user.click(
      await screen.findByRole("checkbox", {
        name: "Selecionar resultados visíveis",
      }),
    );
    await user.click(
      screen.getByRole("checkbox", { name: "Aplicar subclasse" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Aplicar aos selecionados" }),
    );

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Classificação individual salva.",
      ),
    );
  });
});

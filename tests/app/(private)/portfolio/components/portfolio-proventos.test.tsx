// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";

const state = vi.hoisted(() => ({
  query: {
    isPending: false,
    isError: false,
    data: undefined as unknown,
    refetch: vi.fn(),
  },
}));

vi.mock("@/lib/queries/portfolio", () => ({
  usePortfolioProventos: () => state.query,
}));

import { PortfolioProventos } from "@/app/(private)/portfolio/_components/portfolio-proventos";

const emptyData = {
  items: [],
  latestImports: { received: null, upcoming: null },
};

function seedReceived(count: number) {
  state.query.data = {
    ...emptyData,
    items: Array.from({ length: count }, (_, index) => ({
      id: String(index + 1),
      fileName: "origem-de-teste.xlsx",
      status: "RECEIVED",
      product: `Ativo ${index + 1}`,
      eventType: "Rendimento",
      paymentDate: "2026-11-16",
      institution: "Instituição fictícia",
      quantity: String(index + 2),
      unitPrice: "1.17",
      netValue: String(index + 10),
      importedAt: "2026-11-17T12:00:00.000Z",
    })),
  };
}

afterEach(cleanup);
beforeEach(() => {
  state.query.isPending = false;
  state.query.isError = false;
  state.query.data = emptyData;
  state.query.refetch.mockReset();
});

describe("PortfolioProventos", () => {
  it("shows a loading status while the proventos query is pending", () => {
    state.query.isPending = true;
    state.query.data = undefined;

    render(<PortfolioProventos />);

    expect(screen.getByLabelText("Carregando proventos")).toBeTruthy();
    expect(screen.getByText("Recebidos no arquivo mais recente")).toBeTruthy();
    expect(
      screen
        .getByRole("region", { name: "Proventos recebidos" })
        .getAttribute("aria-busy"),
    ).toBe("true");
    expect(screen.queryByText("Sem arquivo")).toBeNull();
  });

  it("offers retry on a query error and requests data again", () => {
    state.query.isError = true;

    render(<PortfolioProventos />);
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));

    expect(screen.getByRole("alert").textContent).toContain(
      "Não foi possível carregar os proventos",
    );
    expect(state.query.refetch).toHaveBeenCalledOnce();
  });

  it("renders an empty state when no proventos have been imported", () => {
    render(<PortfolioProventos />);

    expect(screen.getAllByText("Sem arquivo")).toHaveLength(2);
    expect(screen.queryByText("R$ 0,00")).toBeNull();
    expect(
      screen.getByText("Importe seus relatórios de proventos"),
    ).toBeTruthy();
    expect(
      screen.getByText("Nenhum provento recebido foi importado ainda."),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "A B3 não informou proventos previstos nos arquivos importados.",
      ),
    ).toBeTruthy();
    expect(
      screen.queryByRole("link", { name: "Simular como próximo aporte" }),
    ).toBeNull();
  });

  it("separates received and upcoming rows and links the latest received total to strategy", () => {
    state.query.data = {
      items: [
        {
          id: "received",
          fileName: "recebidos.xlsx",
          status: "RECEIVED",
          product: "HGLG11",
          eventType: "Rendimento",
          paymentDate: "2026-11-16",
          institution: "Inter",
          quantity: "2",
          unitPrice: "1.17",
          netValue: "2.34",
          importedAt: "2026-11-17T12:00:00.000Z",
        },
        {
          id: "upcoming",
          fileName: "a-receber.xlsx",
          status: "UPCOMING",
          product: "XPMI11",
          eventType: "Rendimento",
          paymentDate: "2026-12-01",
          institution: null,
          quantity: "1",
          unitPrice: "0.92",
          netValue: "0.92",
          importedAt: "2026-11-17T12:00:00.000Z",
        },
      ],
      latestImports: {
        received: {
          fileName: "recebidos.xlsx",
          importedAt: "2026-11-17T12:00:00.000Z",
          count: 1,
          total: 2.34,
        },
        upcoming: {
          fileName: "a-receber.xlsx",
          importedAt: "2026-11-17T12:00:00.000Z",
          count: 2,
          total: 1.84,
        },
      },
    };

    render(<PortfolioProventos />);

    expect(screen.getByText("HGLG11")).toBeTruthy();
    expect(screen.getByText("XPMI11")).toBeTruthy();
    expect(screen.getByText("—")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Simular como próximo aporte" })
        .getAttribute("href"),
    ).toBe("/estrategia?aporteCents=234#next-contribution");
    expect(screen.getByText("1 registro · 17/11/2026")).toBeTruthy();
    expect(screen.getByText("2 previsões · 17/11/2026")).toBeTruthy();
    expect(screen.getByText("16/11/2026")).toBeTruthy();
    expect(screen.getByText("01/12/2026")).toBeTruthy();
  });

  it("shares compact details and accessible sorting without hiding desktop columns", async () => {
    const user = userEvent.setup();
    seedReceived(2);
    try {
      render(<PortfolioProventos />);
      const received = within(
        screen.getByRole("region", { name: "Proventos recebidos" }),
      );
      expect(
        received
          .getAllByRole("columnheader")
          .slice(0, 8)
          .map((item) => item.textContent),
      ).toEqual([
        "Ativo",
        "Evento",
        "Pagamento",
        "Instituição",
        "Quantidade",
        "Preço unitário",
        "Valor líquido",
        "Origem",
      ]);
      const details = received.getByRole("button", {
        name: "Ver detalhes: Ativo 1",
      });
      const firstRow = within(details.closest("tr")!);
      expect(
        firstRow.getByText("Ativo 1").closest("td")?.className,
      ).not.toContain("max-md:hidden");
      expect(
        firstRow.getByText("16/11/2026").closest("td")?.className,
      ).not.toContain("max-md:hidden");
      expect(
        firstRow.getByText("R$ 10,00").closest("td")?.className,
      ).not.toContain("max-md:hidden");
      expect(
        firstRow.getByText("origem-de-teste.xlsx").closest("td")?.className,
      ).toContain("max-md:hidden");
      details.focus();
      await user.keyboard("{Enter}");
      expect(details.getAttribute("aria-expanded")).toBe("true");
      expect(
        firstRow.getByText("origem-de-teste.xlsx").closest("td")?.className,
      ).not.toContain("max-md:hidden");
      for (const column of [
        "Evento",
        "Instituição",
        "Quantidade",
        "Preço unitário",
        "Valor líquido",
        "Origem",
      ]) {
        const sort = received.getByRole("button", { name: column });
        fireEvent.click(sort);
        expect(sort.closest("th")?.getAttribute("aria-sort")).toBe("ascending");
      }
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("filters the received table without changing the upcoming table", () => {
    seedReceived(3);
    render(<PortfolioProventos />);
    const received = within(
      screen.getByRole("region", { name: "Proventos recebidos" }),
    );
    fireEvent.click(received.getByRole("button", { name: "Filtros" }));
    fireEvent.change(
      screen.getByRole("textbox", { name: "Valor para Ativo" }),
      {
        target: { value: "3" },
      },
    );
    fireEvent.click(screen.getByRole("button", { name: "Filtrar" }));
    expect(received.getByText("Mostrando 1–1 de 1")).toBeTruthy();
    expect(received.queryByText("Ativo 1")).toBeNull();
    expect(received.getByText("Ativo 3")).toBeTruthy();
    expect(
      screen.getByText(
        "A B3 não informou proventos previstos nos arquivos importados.",
      ),
    ).toBeTruthy();
  });

  it("shares the 10/50 pagination controls", async () => {
    const user = userEvent.setup();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: vi.fn(),
    });
    Object.defineProperties(HTMLElement.prototype, {
      setPointerCapture: { configurable: true, value: vi.fn() },
      hasPointerCapture: { configurable: true, value: vi.fn(() => false) },
      releasePointerCapture: { configurable: true, value: vi.fn() },
    });
    seedReceived(50);
    try {
      render(<PortfolioProventos />);
      const received = within(
        screen.getByRole("region", { name: "Proventos recebidos" }),
      );
      expect(received.getByText("Mostrando 1–10 de 50")).toBeTruthy();
      await user.click(
        received.getByRole("button", { name: "Próxima página" }),
      );
      expect(received.getByText("Mostrando 11–20 de 50")).toBeTruthy();
      await user.click(
        received.getByRole("combobox", { name: "Registros por página" }),
      );
      await user.click(screen.getByRole("option", { name: "50" }));
      expect(received.getByText("Mostrando 1–50 de 50")).toBeTruthy();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("uses plural and singular labels for the latest received and upcoming imports", () => {
    state.query.data = {
      items: [],
      latestImports: {
        received: {
          fileName: "recebidos.xlsx",
          importedAt: "2026-11-17T12:00:00.000Z",
          count: 2,
          total: 3.5,
        },
        upcoming: {
          fileName: "a-receber.xlsx",
          importedAt: "2026-11-18T12:00:00.000Z",
          count: 1,
          total: 1.25,
        },
      },
    };

    render(<PortfolioProventos />);

    expect(screen.getByText("2 registros · 17/11/2026")).toBeTruthy();
    expect(screen.getByText("1 previsão · 18/11/2026")).toBeTruthy();
  });

  it("refreshes when the import flow announces updated proventos", () => {
    const { unmount } = render(<PortfolioProventos />);

    window.dispatchEvent(new Event("proventos:updated"));
    expect(state.query.refetch).toHaveBeenCalledOnce();

    unmount();
    window.dispatchEvent(new Event("proventos:updated"));
    expect(state.query.refetch).toHaveBeenCalledOnce();
  });
});

it("keeps a zero from a confirmed file separate from an absent file", () => {
  state.query.data = {
    ...emptyData,
    latestImports: {
      received: { total: 0, count: 1, importedAt: "2026-11-17T12:00:00.000Z" },
      upcoming: null,
    },
  };
  render(<PortfolioProventos />);
  expect(screen.getByText("R$ 0,00")).toBeTruthy();
  expect(screen.getByText("Sem arquivo")).toBeTruthy();
  expect(
    screen.queryByRole("link", { name: "Simular como próximo aporte" }),
  ).toBeNull();
});

// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import DemoPage from "@/app/(public)/demonstracao/page";

Object.defineProperty(globalThis, "ResizeObserver", {
  configurable: true,
  value: class {
    constructor(private readonly callback: ResizeObserverCallback) {}
    observe(target: Element) {
      this.callback(
        [
          {
            target,
            contentRect: { width: 500, height: 220 },
          } as ResizeObserverEntry,
        ],
        this as unknown as ResizeObserver,
      );
    }
    unobserve() {}
    disconnect() {}
  },
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("fictional portfolio demonstration page", () => {
  it("guides a visitor from the monthly result to a fictional assistant answer", async () => {
    const user = userEvent.setup();
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    render(<DemoPage />);

    expect(screen.getByText("R$ 800")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Ver a reserva" }));
    expect(screen.getByText("75% da meta · faltam R$ 2.500")).toBeTruthy();
    await user.click(
      screen.getByRole("button", { name: "Experimentar o assistente" }),
    );
    expect(screen.queryByText(/40% dos R\$ 46\.000/)).toBeNull();
    await user.click(
      screen.getByRole("button", {
        name: "Onde está a maior parte da minha carteira?",
      }),
    );
    expect(screen.getByText(/40% dos R\$ 46\.000/)).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Explorar a carteira de exemplo" })
        .getAttribute("href"),
    ).toBe("#explorar-demonstracao");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("adds one fictional expense with the keyboard, keeps it across steps and undoes it", async () => {
    const user = userEvent.setup();
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    render(<DemoPage />);

    const add = screen.getByRole("button", {
      name: "Adicionar compra de mercado (R$ 100)",
    });
    add.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByText("R$ 4.300")).toBeTruthy();
    expect(screen.getByText("R$ 700")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("R$ 700");
    expect(
      screen.queryByRole("button", { name: /Adicionar compra/ }),
    ).toBeNull();

    await user.click(screen.getByRole("button", { name: "Ver a reserva" }));
    await user.click(screen.getByRole("tab", { name: "1. Meu mês" }));
    expect(screen.getByText("R$ 700")).toBeTruthy();
    await user.click(
      screen.getByRole("button", { name: "Desfazer compra de exemplo" }),
    );
    expect(screen.getByText("R$ 4.200")).toBeTruthy();
    expect(screen.getByText("R$ 800")).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("introduces the preview and offers separate signup and login paths", () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    render(<DemoPage />);

    expect(
      screen.getByRole("heading", {
        name: "Experimente organizar seu mês.",
      }),
    ).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Posições/ })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Objetivos/ })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Estratégia/ })).toBeTruthy();
    expect(screen.getByText(/Explore com dados fictícios/)).toBeTruthy();
    expect(
      screen.getByText(/Nada aqui consulta ou altera uma conta real/),
    ).toBeTruthy();
    expect(screen.getByText(/não é recomendação nem projeção/)).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
    const signup = screen.getByRole("link", {
      name: "Criar conta beta gratuita",
    });
    const login = screen.getByRole("link", { name: "Já tenho conta" });
    expect(signup.getAttribute("href")).toBe("/cadastro");
    expect(login.getAttribute("href")).toBe("/entrar");
    expect(signup.compareDocumentPosition(login)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });
});

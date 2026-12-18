// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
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

vi.mock("next/image", () => ({
  default: ({
    alt,
    fill: _fill,
    priority: _priority,
    unoptimized: _unoptimized,
    ...props
  }: React.ImgHTMLAttributes<HTMLImageElement> & {
    fill?: boolean;
    priority?: boolean;
    unoptimized?: boolean;
  }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt={alt} {...props} />
  ),
}));

import { LandingPage } from "@/app/(public)/_components/landing-page";

afterEach(cleanup);

describe("LandingPage", () => {
  it("explains the product and keeps the public paths grounded in existing flows", () => {
    render(<LandingPage />);

    expect(
      screen.getByRole("heading", {
        name: "Veja o que mudou nas finanças. Combine o próximo passo.",
      }),
    ).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Ver demonstração" })
        .getAttribute("href"),
    ).toBe("/demonstracao#mesa-do-planejador");
    expect(
      screen
        .getByRole("link", { name: "Organizar minhas finanças" })
        .getAttribute("href"),
    ).toBe("/demonstracao#visita-financeira");
    expect(
      screen
        .getAllByRole("link")
        .filter((link) => link.getAttribute("href") === "/demonstracao"),
    ).toHaveLength(1);
    expect(
      screen
        .getByRole("link", { name: "Criar conta beta gratuita" })
        .getAttribute("href"),
    ).toBe("/cadastro");
    expect(
      screen.getByRole("heading", { name: "Crie sua conta beta" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Antes de explorar" }),
    ).toBeTruthy();
    expect(
      screen.getByText(
        /Dados, pessoas, instituições e percentuais são fictícios/,
      ),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Comece pelo período beta." }),
    ).toBeTruthy();
    expect(screen.queryByText(/R\$ 19,90/)).toBeNull();
    expect(
      screen.getByText("A assinatura paga ainda não está disponível."),
    ).toBeTruthy();
  });

  it("keeps the two authentic captures linked to their live public examples", () => {
    render(<LandingPage />);

    expect(
      screen.getByRole("img", { name: /sobram R\$ 700 após uma compra/ }),
    ).toHaveProperty("width", 716);
    expect(
      screen.getByRole("img", { name: /meta é a reserva de emergência/ }),
    ).toHaveProperty("width", 1216);
    expect(
      screen
        .getByRole("link", { name: "Testar a visão do mês" })
        .getAttribute("href"),
    ).toBe("/demonstracao#visita-financeira");
    expect(
      screen
        .getByRole("link", { name: "Testar a revisão do planejador" })
        .getAttribute("href"),
    ).toBe("/demonstracao#mesa-do-planejador");
  });

  it("presents the approved content areas and educational topics", () => {
    render(<LandingPage />);

    expect(
      screen.getByRole("heading", {
        name: "Mais contexto para cuidar do seu dinheiro com calma.",
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", {
        name: "Você não precisa virar especialista para dar o primeiro passo.",
      }),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Renda fixa" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Ações e BDRs" })).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "ETFs internacionais" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Fundos imobiliários (FIIs)" }),
    ).toBeTruthy();
  });
});

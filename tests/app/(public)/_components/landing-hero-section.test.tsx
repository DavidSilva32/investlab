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

import { LandingHeroSection } from "@/app/(public)/_components/landing-hero-section";

afterEach(cleanup);

describe("LandingHeroSection", () => {
  it("shows the main value proposition and one primary demonstration action", () => {
    render(<LandingHeroSection />);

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
    expect(screen.getByText("Recebi um convite").closest("details")?.open).toBe(
      false,
    );
  });

  it("explains the existing sign-in and consent steps without exposing a code", () => {
    render(<LandingHeroSection />);

    const details = screen.getByText("Recebi um convite").closest("details");
    expect(details).toBeTruthy();
    details!.open = true;
    expect(screen.getByText(/Entre com o e-mail do convite/)).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Entrar na minha conta" })
        .getAttribute("href"),
    ).toBe("/entrar");
    expect(
      screen
        .getByRole("link", { name: "Já entrei: abrir compartilhamento" })
        .getAttribute("href"),
    ).toBe("/privacidade-conta#compartilhamento-com-planejador");
  });

  it("shows a fictional monthly review with the contribution separate from the balance", () => {
    render(<LandingHeroSection />);

    expect(
      screen.getByRole("region", { name: "Revisão de novembro" }),
    ).toBeTruthy();
    expect(screen.getByText("Revisão fictícia")).toBeTruthy();
    expect(screen.getByText("R$ 42.000")).toBeTruthy();
    expect(screen.getByText("R$ 44.550")).toBeTruthy();
    expect(screen.getByText(/O aporte registrado foi de R\$ 800/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Próximo passo" })).toBeTruthy();
  });

  it("clearly marks the sample finances as fictional", () => {
    render(<LandingHeroSection />);

    expect(
      screen.getByRole("region", {
        name: "Prévia fictícia da vida financeira no InvestLab",
      }),
    ).toBeTruthy();
    expect(screen.getByText("Entradas registradas")).toBeTruthy();
    expect(screen.getByText("Saídas registradas")).toBeTruthy();
    expect(screen.getByText("Sobra registrada no mês")).toBeTruthy();
    expect(screen.getByText("R$ 800")).toBeTruthy();
    expect(
      screen.getByText("O que ainda falta pagar não entra nessa sobra."),
    ).toBeTruthy();
    expect(screen.getByText("Cenário fictício")).toBeTruthy();
    expect(screen.getByText("75% da meta")).toBeTruthy();
  });
});

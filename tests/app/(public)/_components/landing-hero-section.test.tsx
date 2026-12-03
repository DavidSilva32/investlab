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
        name: "Entenda para onde foi seu dinheiro e quanto sobrou no mês.",
      }),
    ).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Testar sem cadastro" })
        .getAttribute("href"),
    ).toBe("/demonstracao");
    expect(screen.getAllByRole("link")).toHaveLength(1);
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

// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { LandingHeroSection } from "@/app/(public)/_components/landing-hero-section";

afterEach(cleanup);

it("leads with one short promise, the product clip, and distinct experiment and planner paths", () => {
  render(<LandingHeroSection />);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(
    /Veja seu dinheiro.*Planeje o próximo passo/,
  );
  expect(
    screen.getByRole("link", { name: "Experimentar" }).getAttribute("href"),
  ).toBe("/demonstracao#visita-financeira");
  expect(
    screen
      .getByRole("link", { name: "Sou planejador financeiro" })
      .getAttribute("href"),
  ).toBe("/demonstracao#mesa-do-planejador");
  expect(
    screen.getByLabelText("Visita em vídeo pelo painel do InvestLab"),
  ).toBeTruthy();
  expect(screen.queryByRole("textbox")).toBeNull();
});

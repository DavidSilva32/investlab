// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LandingPage } from "@/app/(public)/_components/landing-page";

vi.mock("@/app/(public)/_components/landing-chart-motion", () => ({
  LandingChartMotion: ({ children }: { children: React.ReactNode }) => (
    <div id="beneficios">{children}</div>
  ),
}));

afterEach(cleanup);

it("tells a single short product story using labeled example charts without pretending to be the interactive demo", () => {
  render(<LandingPage />);
  for (const name of [
    "Entenda seu mês",
    "Enxergue sua carteira",
    "Olhe além da cotação.",
  ]) {
    expect(screen.getByRole("heading", { name })).toBeTruthy();
  }
  expect(
    screen
      .getByRole("link", { name: "Explorar sem cadastro" })
      .getAttribute("href"),
  ).toBe("/demonstracao#visita-financeira");
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.queryByRole("tab")).toBeNull();
  expect(screen.getAllByText(/Valores ilustrativos/)).toHaveLength(1);
  expect(screen.getByText("R$ 800")).toBeTruthy();
  expect(screen.getByText("Como chegamos a esse valor")).toBeTruthy();
  expect(screen.getByText("Recebi um convite")).toBeTruthy();
  expect(screen.getByText("R$ 46.000")).toBeTruthy();
  expect(screen.getByText("70% da meta")).toBeTruthy();
  expect(screen.getByText("Histórico realizado")).toBeTruthy();
  expect(screen.getByText("Evolução patrimonial")).toBeTruthy();
  expect(screen.getByText("Fundamentos anuais")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Receita" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Lucro líquido" })).toBeTruthy();
  expect(
    screen.getByRole("heading", { name: "Patrimônio líquido" }),
  ).toBeTruthy();
  expect(screen.getByText("Ver resultados anuais")).toBeTruthy();
  expect(screen.getByText("R$ 120 mi em 2025")).toBeTruthy();
  expect(screen.getByText("R$ 18 mi em 2025")).toBeTruthy();
  expect(screen.getByText("Histórico de preço de fechamento")).toBeTruthy();
});

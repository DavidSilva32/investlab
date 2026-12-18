// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { LandingPage } from "@/app/(public)/_components/landing-page";

afterEach(cleanup);

it("tells a single short product story without fake interactive controls or repeated sample disclaimers", () => {
  render(<LandingPage />);
  for (const name of [
    "Entenda seu mês",
    "Enxergue sua carteira",
    "Transforme metas em plano",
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
  expect(screen.queryByText(/dados fictícios|simulação/i)).toBeNull();
});

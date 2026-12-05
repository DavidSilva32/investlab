// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it } from "vitest";
import { LandingDemoVideo } from "@/app/(public)/_components/landing-demo-video";
import { LandingHeroSection } from "@/app/(public)/_components/landing-hero-section";

afterEach(cleanup);

it("keeps the direct test action as a regular link outside the optional video", () => {
  render(<LandingHeroSection />);
  const direct = screen.getByRole("link", { name: "Testar sem cadastro" });
  expect(direct.getAttribute("href")).toBe("/demonstracao");
  expect(
    screen.getByRole("button", { name: "Ver o InvestLab em 1 minuto" }),
  ).toBeTruthy();
  expect(document.querySelector("video")).toBeNull();
});

it("loads no video until requested and shows a text alternative if it fails", async () => {
  const user = userEvent.setup();
  render(<LandingDemoVideo />);
  const trigger = screen.getByRole("button", {
    name: "Ver o InvestLab em 1 minuto",
  });
  trigger.focus();
  await user.keyboard("{Enter}");
  const dialog = screen.getByRole("dialog", { name: "Veja como funciona" });
  const items = within(dialog);
  const video = items.getByLabelText("Demonstração em vídeo do InvestLab");
  expect(video.getAttribute("preload")).toBe("none");
  expect(video.getAttribute("autoplay")).toBeNull();
  expect(video.querySelector("track")?.getAttribute("srclang")).toBe("pt-BR");
  expect(
    items
      .getByRole("link", { name: "Testar sem cadastro" })
      .getAttribute("href"),
  ).toBe("/demonstracao");
  const summary = items.getByRole("button", { name: "Ler resumo do vídeo" });
  expect(summary.getAttribute("aria-expanded")).toBe("false");
  await user.click(summary);
  expect(items.getByText(/explorar sem criar conta/)).toBeTruthy();
  await user.click(summary);
  fireEvent.error(video.querySelector("source")!);
  expect(items.getByRole("status").textContent).toContain(
    "O vídeo não carregou",
  );
  expect(items.getByText(/explorar sem criar conta/)).toBeTruthy();
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(trigger);
  await user.keyboard("{Enter}");
  expect(screen.queryByRole("status")).toBeNull();
});

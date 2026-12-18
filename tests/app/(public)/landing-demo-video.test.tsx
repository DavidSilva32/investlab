// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  waitFor,
  render,
  screen,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { LandingDemoVideo } from "@/app/(public)/_components/landing-demo-video";
import { LandingHeroSection } from "@/app/(public)/_components/landing-hero-section";

afterEach(cleanup);

it("keeps the direct test action as a regular link outside the optional video", () => {
  render(<LandingHeroSection />);
  const direct = screen.getByRole("link", { name: "Ver demonstração" });
  expect(direct.getAttribute("href")).toBe("/demonstracao#mesa-do-planejador");
  expect(
    screen.getByRole("button", { name: "Ver o InvestLab em 1 minuto" }),
  ).toBeTruthy();
  const video = screen.getByLabelText("Demonstração em vídeo do InvestLab");
  expect(video.getAttribute("preload")).toBe("none");
  expect(video.hasAttribute("controls")).toBe(false);
});

it("plays inline only on request and shows a text alternative if it fails", async () => {
  const user = userEvent.setup();
  render(<LandingDemoVideo />);
  const trigger = screen.getByRole("button", {
    name: "Ver o InvestLab em 1 minuto",
  });
  const region = screen.getByRole("region", {
    name: "Veja o InvestLab em funcionamento",
  });
  const items = within(region);
  const video = items.getByLabelText("Demonstração em vídeo do InvestLab");
  const play = vi
    .spyOn(HTMLMediaElement.prototype, "play")
    .mockImplementation(function (this: HTMLMediaElement) {
      fireEvent.play(this);
      return Promise.resolve();
    });
  try {
    expect(play).not.toHaveBeenCalled();
    expect(video.getAttribute("autoplay")).toBeNull();
    expect(video.getAttribute("playsinline")).not.toBeNull();
    expect(video.querySelector("track")?.getAttribute("srclang")).toBe("pt-BR");
    trigger.focus();
    await user.keyboard("{Enter}");
    expect(play).toHaveBeenCalledOnce();
    expect(video.hasAttribute("controls")).toBe(true);
    expect(document.activeElement).toBe(video);
    expect(screen.queryByRole("dialog")).toBeNull();
    const summary = items.getByRole("button", { name: "Ler resumo do vídeo" });
    expect(summary.getAttribute("aria-expanded")).toBe("false");
    fireEvent.error(video.querySelector("source")!);
    expect(items.getByRole("status").textContent).toContain(
      "O vídeo não carregou",
    );
    expect(items.getByText(/explorar sem criar conta/)).toBeTruthy();
  } finally {
    play.mockRestore();
  }
});

it("offers the summary when the browser rejects playback", async () => {
  const user = userEvent.setup();
  const play = vi
    .spyOn(HTMLMediaElement.prototype, "play")
    .mockRejectedValue(new Error("playback denied"));
  try {
    render(<LandingDemoVideo />);
    await user.click(
      screen.getByRole("button", { name: "Ver o InvestLab em 1 minuto" }),
    );
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain(
        "O vídeo não carregou",
      ),
    );
    expect(screen.getByText(/explorar sem criar conta/)).toBeTruthy();
  } finally {
    play.mockRestore();
  }
});

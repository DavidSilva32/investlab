// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useRef } from "react";
import { LandingDemoVideo } from "@/app/(public)/_components/landing-demo-video";

vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return { ...react, useRef: vi.fn(react.useRef) };
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("offers the real clip on request with native controls, no autoplay or sound, and Portuguese captions", () => {
  render(<LandingDemoVideo />);
  const video = screen.getByLabelText<HTMLVideoElement>(
    "Visita em vídeo pelo painel do InvestLab",
  );
  expect(video.autoplay).toBe(false);
  expect(video.muted).toBe(true);
  expect(video.controls).toBe(false);
  expect(
    screen.getByRole("button", { name: "Ver vídeo de 35 s" }),
  ).toBeTruthy();
  expect(video.playsInline).toBe(true);
  expect(video.preload).toBe("none");
  expect(video.querySelector("source")?.getAttribute("src")).toBe(
    "/videos/visita-investlab.mp4",
  );
  expect(video.querySelector("track")?.getAttribute("srclang")).toBe("pt-BR");
});
it("keeps the product picture and announces a media error", () => {
  render(<LandingDemoVideo />);
  fireEvent.error(
    screen.getByLabelText("Visita em vídeo pelo painel do InvestLab"),
  );
  expect(screen.getByRole("img", { name: /Painel do InvestLab/ })).toBeTruthy();
  expect(screen.getByText(/Vídeo indisponível/)).toBeTruthy();
});

it("hands playback to native controls and focuses the video only when it starts", () => {
  const play = vi
    .spyOn(HTMLMediaElement.prototype, "play")
    .mockResolvedValue(undefined);
  render(<LandingDemoVideo />);
  const video = screen.getByLabelText<HTMLVideoElement>(
    "Visita em vídeo pelo painel do InvestLab",
  );

  expect(play).not.toHaveBeenCalled();
  expect(video.tabIndex).toBe(-1);
  fireEvent.click(screen.getByRole("button", { name: "Ver vídeo de 35 s" }));

  expect(play).toHaveBeenCalledOnce();
  expect(video.controls).toBe(true);
  expect(video.tabIndex).toBe(0);
  expect(video.getAttribute("aria-hidden")).toBe("false");
  expect(screen.getByText("35 s · com legendas")).toBeTruthy();
  expect(screen.queryByRole("img", { name: /Painel do InvestLab/ })).toBeNull();

  fireEvent.playing(video);
  expect(document.activeElement).toBe(video);
});

it("restores the product picture when a requested video cannot play", async () => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockRejectedValue(
    new Error("Playback unavailable"),
  );
  render(<LandingDemoVideo />);

  fireEvent.click(screen.getByRole("button", { name: "Ver vídeo de 35 s" }));

  expect((await screen.findByRole("status")).textContent).toMatch(
    /Vídeo indisponível/,
  );
  expect(screen.getByRole("img", { name: /Painel do InvestLab/ })).toBeTruthy();
  expect(
    screen.queryByRole("button", { name: "Ver vídeo de 35 s" }),
  ).toBeNull();
});

it("reports failure from the video source before playback starts", () => {
  render(<LandingDemoVideo />);
  const video = screen.getByLabelText(
    "Visita em vídeo pelo painel do InvestLab",
  );
  fireEvent.error(video.getElementsByTagName("source")[0]);

  expect(screen.getByRole("status").textContent).toMatch(/Vídeo indisponível/);
  expect(screen.getByRole("img", { name: /Painel do InvestLab/ })).toBeTruthy();
});

it("keeps the video cover if its DOM ref is unavailable", () => {
  const disconnectedRef = { current: null };
  vi.mocked(useRef).mockReturnValueOnce(disconnectedRef);
  const play = vi
    .spyOn(HTMLMediaElement.prototype, "play")
    .mockResolvedValue(undefined);
  render(<LandingDemoVideo />);
  const video = screen.getByLabelText(
    "Visita em vídeo pelo painel do InvestLab",
  );
  disconnectedRef.current = null;

  fireEvent.click(screen.getByRole("button", { name: "Ver vídeo de 35 s" }));
  fireEvent.playing(video);

  expect(play).not.toHaveBeenCalled();
  expect(screen.getByRole("img", { name: /Painel do InvestLab/ })).toBeTruthy();
  expect(document.activeElement).not.toBe(video);
});

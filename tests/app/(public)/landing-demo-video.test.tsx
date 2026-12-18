// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { LandingDemoVideo } from "@/app/(public)/_components/landing-demo-video";

afterEach(cleanup);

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

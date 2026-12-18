// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { LandingLearningSection } from "@/app/(public)/_components/landing-learning-section";

afterEach(cleanup);

it.each([
  ["Quanto sobrou no mês?", "quanto-sobrou"],
  ["Como funciona a reserva de emergência?", "reserva-emergencia"],
])(
  "offers %s with native controls and Portuguese captions, only on request",
  (title, file) => {
    render(<LandingLearningSection />);
    const player = screen.getByLabelText<HTMLVideoElement>(title);

    expect(screen.getByRole("heading", { name: title })).toBeTruthy();
    expect(player.controls).toBe(true);
    expect(player.autoplay).toBe(false);
    expect(player.preload).toBe("none");
    expect(player.getAttribute("poster")).toBe(`/videos/${file}.webp`);
    expect(player.querySelector("source")?.getAttribute("src")).toBe(
      `/videos/${file}.mp4`,
    );
    expect(
      player
        .querySelector("track[kind=captions][srclang=pt-BR]")
        ?.getAttribute("src"),
    ).toBe(`/videos/${file}.pt-BR.vtt`);
  },
);

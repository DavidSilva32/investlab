// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { AssetClassLearningVideo } from "@/app/(private)/learn/_components/asset-class-learning-video";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function mount() {
  const onGoToExercise = vi.fn();
  render(
    <AssetClassLearningVideo
      label="Ações"
      src="/videos/stocks.mp4"
      poster="/poster.png"
      captions="/videos/stocks.pt-BR.vtt"
      summary={["Uma ação representa parte de uma empresa."]}
      onGoToExercise={onGoToExercise}
    />,
  );
  const video = screen.getByLabelText<HTMLVideoElement>(
    "Vídeo educativo: Ações",
  );
  return { video, onGoToExercise };
}

it("offers Portuguese captions and lets keyboard users read and continue without loading the video", async () => {
  const user = userEvent.setup();
  const { video, onGoToExercise } = mount();
  const track = video.querySelector("track");
  expect(video.getAttribute("preload")).toBe("none");
  expect(track?.getAttribute("kind")).toBe("captions");
  expect(track?.getAttribute("srclang")).toBe("pt-BR");
  expect(track?.getAttribute("src")).toBe("/videos/stocks.pt-BR.vtt");
  const trigger = screen.getByRole("button", { name: "Ler resumo da aula" });
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  trigger.focus();
  await user.keyboard("{Enter}");
  expect(
    screen.getByText("Uma ação representa parte de uma empresa."),
  ).toBeTruthy();
  await user.tab();
  await user.keyboard("{Enter}");
  expect(onGoToExercise).toHaveBeenCalledOnce();
});

it("opens the summary if the media source fails and retries only when requested", async () => {
  const user = userEvent.setup();
  const { video } = mount();
  const load = vi.spyOn(video, "load").mockImplementation(() => {});
  const play = vi
    .spyOn(video, "play")
    .mockRejectedValue(new Error("Vídeo indisponível"));
  fireEvent.error(video.querySelector("source")!);
  expect(screen.getByRole("status").textContent).toContain(
    "O vídeo não carregou",
  );
  expect(
    screen.getByText("Uma ação representa parte de uma empresa."),
  ).toBeTruthy();
  expect(load).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Tentar novamente" }));
  expect(load).toHaveBeenCalledOnce();
  expect(play).toHaveBeenCalledOnce();
  expect(screen.getByRole("status").textContent).toContain(
    "O vídeo não carregou",
  );
  expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeTruthy();
  play.mockResolvedValueOnce(undefined);
  await user.keyboard("{Enter}");
  expect(play).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("status")).toBeTruthy();
  fireEvent.playing(video);
  expect(screen.queryByRole("status")).toBeNull();
  expect(
    screen.getByRole("button", { name: "Ir para o exercício" }),
  ).toBeTruthy();
});

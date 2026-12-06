// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { LearningContinueCourse } from "@/app/(private)/learn/_components/learning-continue-course";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const reply = (courses: unknown[]) => ({
  ok: true,
  json: async () => ({ courses }),
});
const checkpoint = (
  courseId: string,
  updatedAt: string,
  currentVersionPassed = false,
  hasCurrentVersionProgress = true,
) => ({ courseId, updatedAt, currentVersionPassed, hasCurrentVersionProgress });

it("offers one link to the most recent ongoing course from the current version", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        reply([
          checkpoint("fiis", "2026-12-01"),
          checkpoint("fixed_income", "2026-12-03"),
          checkpoint("brazilian_equities", "2026-12-05", true),
          checkpoint("international_etfs", "2026-12-06", false, false),
        ]),
      ),
  );
  render(<LearningContinueCourse />);
  expect(
    (await screen.findByRole("link", { name: "Continuar curso" })).getAttribute(
      "href",
    ),
  ).toBe("/aprender?class=fixed_income#class-content");
});

it("recognizes a completed current course without offering to restart it", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(reply([checkpoint("fiis", "2026-12-01", true)])),
  );
  render(<LearningContinueCourse />);
  expect(
    await screen.findByText("Você concluiu os cursos que iniciou."),
  ).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Continuar curso" })).toBeNull();
});

it("distinguishes read failure from no current progress and permits retry", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(reply([])),
  );
  render(<LearningContinueCourse />);
  expect(
    await screen.findByText("Não foi possível consultar seu progresso."),
  ).toBeTruthy();
  await userEvent.click(
    screen.getByRole("button", { name: "Tentar novamente" }),
  );
  expect(
    await screen.findByText("Você ainda não iniciou um curso nesta versão."),
  ).toBeTruthy();
});

it.each([true, false])(
  "discards late progress after unmount (success: %s)",
  async (success) => {
    let settle!: () => void;
    const fetchMock = vi.fn(
      (_url: RequestInfo | URL, _init?: RequestInit) =>
        new Promise((resolve, reject) => {
          settle = () =>
            success ? resolve(reply([])) : reject(new Error("offline"));
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const view = render(<LearningContinueCourse />);
    const signal = fetchMock.mock.calls[0][1]?.signal;
    view.unmount();
    expect(signal?.aborted).toBe(true);
    await act(async () => settle());
  },
);

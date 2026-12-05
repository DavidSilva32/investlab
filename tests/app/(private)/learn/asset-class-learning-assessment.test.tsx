// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AssetClassLearningAssessment } from "@/app/(private)/learn/_components/asset-class-learning-assessment";
import { assetClassLearningContent } from "@/lib/asset-class-learning";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const questions = assetClassLearningContent.fiis.assessment;

function setReducedMotion(matches: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      matches,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

async function answerQuestion(index: number, correctly: boolean) {
  const question = questions[index];
  const answerIndex = correctly
    ? question.correctOptionIndex
    : (question.correctOptionIndex + 1) % question.options.length;
  fireEvent.click(
    await screen.findByRole("radio", {
      name: question.options[answerIndex].text,
    }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Conferir resposta" }));
}

describe("AssetClassLearningAssessment", () => {
  it("calculates a passing score, awards a medal, and reports the completion", async () => {
    setReducedMotion(false);
    const onComplete = vi.fn().mockResolvedValue({ score: 7, passed: true });
    render(
      <AssetClassLearningAssessment
        questions={questions}
        onComplete={onComplete}
      />,
    );

    for (const [index] of questions.entries()) {
      await answerQuestion(index, index < 7);
      fireEvent.click(
        screen.getByRole("button", {
          name:
            index === questions.length - 1
              ? "Ver resultado"
              : "Próxima pergunta",
        }),
      );
    }

    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toContain(
        "Você conquistou sua medalha!",
      ),
    );
    expect(screen.getByRole("status").textContent).toContain("7,0/10");
    const celebration = screen.getByTestId("learning-exam-celebration");
    expect(celebration).toBeTruthy();
    expect(
      screen.getByRole("status").querySelector(".learning-achievement-pop"),
    ).toBeTruthy();
    expect(onComplete).toHaveBeenCalledWith(
      expect.objectContaining({
        attemptId: expect.any(String),
        answers: expect.any(Array),
      }),
    );
    expect(screen.getByRole("button", { name: "Refazer prova" })).toBeTruthy();
    expect(celebration.getAttribute("aria-hidden")).toBe("true");
  });

  it("restores a failed result without a recorded best score", () => {
    render(
      <AssetClassLearningAssessment
        questions={questions}
        initialResult={{ score: 6, passed: false }}
      />,
    );

    expect(screen.getByRole("status").textContent).toContain(
      "Você está quase lá",
    );
    expect(screen.getByRole("status").textContent).toContain("6,0/10");
  });

  it("does not repeat the celebration when the course was already passed", async () => {
    setReducedMotion(false);
    render(
      <AssetClassLearningAssessment
        questions={questions.slice(0, 1)}
        coursePreviouslyPassed
        onComplete={vi.fn().mockResolvedValue({ score: 10, passed: true })}
      />,
    );

    await answerQuestion(0, true);
    fireEvent.click(screen.getByRole("button", { name: "Ver resultado" }));

    await screen.findByText("Curso concluído!");
    expect(screen.queryByText("Você conquistou sua medalha!")).toBeNull();
    expect(
      screen.getByRole("status").querySelector(".learning-achievement-pop"),
    ).toBeNull();
  });

  it("shuffles again on retake while submitting the original option index", async () => {
    setReducedMotion(true);
    const random = vi.spyOn(Math, "random").mockReturnValue(0.99);
    const onComplete = vi.fn().mockResolvedValue({ score: 10, passed: true });
    render(
      <AssetClassLearningAssessment
        questions={questions.slice(0, 1)}
        onComplete={onComplete}
      />,
    );
    const correctText = questions[0].options[0].text;
    const first = await screen.findAllByRole("radio");
    expect(first[0]).toBe(screen.getByRole("radio", { name: correctText }));
    await answerQuestion(0, true);
    fireEvent.click(screen.getByRole("button", { name: "Ver resultado" }));
    await screen.findByRole("button", { name: "Refazer prova" });

    random.mockReturnValue(0);
    fireEvent.click(screen.getByRole("button", { name: "Refazer prova" }));
    const next = await screen.findAllByRole("radio");
    expect(next[3]).toBe(screen.getByRole("radio", { name: correctText }));
    await answerQuestion(0, true);
    fireEvent.click(screen.getByRole("button", { name: "Ver resultado" }));
    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(2));
    expect(
      onComplete.mock.calls.map(([submission]) => submission.answers),
    ).toEqual([[0], [0]]);
    expect(onComplete.mock.calls[0][0].attemptId).not.toBe(
      onComplete.mock.calls[1][0].attemptId,
    );
  });

  it("does not celebrate a second passing attempt in the same visit", async () => {
    setReducedMotion(false);
    const onComplete = vi.fn().mockResolvedValue({ score: 10, passed: true });
    render(
      <AssetClassLearningAssessment
        questions={questions.slice(0, 1)}
        onComplete={onComplete}
      />,
    );

    await answerQuestion(0, true);
    fireEvent.click(screen.getByRole("button", { name: "Ver resultado" }));
    await screen.findByText("Você conquistou sua medalha!");
    fireEvent.click(screen.getByRole("button", { name: "Refazer prova" }));

    await answerQuestion(0, true);
    fireEvent.click(screen.getByRole("button", { name: "Ver resultado" }));

    await screen.findByText("Curso concluído!");
    expect(screen.queryByText("Você conquistou sua medalha!")).toBeNull();
    expect(
      screen.getByRole("status").querySelector(".learning-achievement-pop"),
    ).toBeNull();
    expect(onComplete).toHaveBeenCalledTimes(2);
  });

  it("keeps the new-approval message static when reduced motion is preferred", async () => {
    setReducedMotion(true);
    render(
      <AssetClassLearningAssessment
        questions={questions.slice(0, 1)}
        onComplete={vi.fn().mockResolvedValue({ score: 10, passed: true })}
      />,
    );

    await answerQuestion(0, true);
    fireEvent.click(screen.getByRole("button", { name: "Ver resultado" }));

    await screen.findByText("Você conquistou sua medalha!");
    expect(
      screen.getByRole("status").querySelector(".learning-achievement-pop"),
    ).toBeNull();
    expect(screen.queryByTestId("learning-exam-celebration")).toBeNull();
  });

  it("keeps a prior medal while clearly identifying a failed updated exam", () => {
    render(
      <AssetClassLearningAssessment
        questions={questions}
        initialResult={{
          score: 6,
          passed: true,
          attemptPassed: false,
          bestScore: 6,
        }}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Aprovação anterior preservada" }),
    ).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("6,0/10");
    expect(screen.getByRole("status").textContent).toContain(
      "A nota desta prova ficou abaixo de 7,0. Sua medalha continua no perfil.",
    );
    expect(screen.queryByText(/Melhor nota aprovada/)).toBeNull();
  });

  it("uses a passing result as the best score when no explicit best is saved", () => {
    render(
      <AssetClassLearningAssessment
        questions={questions}
        initialResult={{ score: 7, passed: true }}
      />,
    );

    expect(screen.getByRole("status").textContent).toContain(
      "Curso concluído!",
    );
    expect(screen.getByRole("status").textContent).toContain("7,0/10");
  });

  it("keeps a retry available below seven and resets the exam", async () => {
    render(<AssetClassLearningAssessment questions={questions} />);

    for (const [index] of questions.entries()) {
      await answerQuestion(index, index < 6);
      fireEvent.click(
        screen.getByRole("button", {
          name:
            index === questions.length - 1
              ? "Ver resultado"
              : "Próxima pergunta",
        }),
      );
    }

    expect(screen.getByRole("status").textContent).toContain(
      "Você está quase lá",
    );
    expect(screen.getByRole("status").textContent).toContain("6,0/10");
    fireEvent.click(screen.getByRole("button", { name: "Refazer prova" }));
    expect(screen.getByText("1 de 10")).toBeTruthy();
    await screen.findAllByRole("radio");
    expect(
      screen
        .getByRole("button", { name: "Conferir resposta" })
        .hasAttribute("disabled"),
    ).toBe(true);
    expect(screen.queryByText("6,0/10")).toBeNull();
  });

  it("does not celebrate a passing result that was not persisted", async () => {
    render(<AssetClassLearningAssessment questions={questions.slice(0, 1)} />);

    await answerQuestion(0, true);
    fireEvent.click(screen.getByRole("button", { name: "Ver resultado" }));

    await screen.findByText("Curso concluído!");
    expect(screen.queryByText("Você conquistou sua medalha!")).toBeNull();
    expect(
      screen.getByRole("status").querySelector(".learning-achievement-pop"),
    ).toBeNull();
  });

  it("keeps answers and the attempt id when saving fails, then retries", async () => {
    const onComplete = vi
      .fn()
      .mockRejectedValueOnce(new Error("temporary failure"))
      .mockResolvedValueOnce({ score: 10, passed: true });
    render(
      <AssetClassLearningAssessment
        questions={questions}
        onComplete={onComplete}
      />,
    );

    for (const [index] of questions.entries()) {
      await answerQuestion(index, true);
      fireEvent.click(
        screen.getByRole("button", {
          name:
            index === questions.length - 1
              ? "Ver resultado"
              : "Próxima pergunta",
        }),
      );
    }

    expect((await screen.findByRole("alert")).textContent).toContain(
      "suas respostas foram mantidas",
    );
    expect(
      screen.getByRole("button", {
        name: "Tentar salvar o resultado novamente",
      }),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Tentar salvar o resultado novamente",
      }),
    );

    await screen.findByText("Você conquistou sua medalha!");
    expect(onComplete).toHaveBeenCalledTimes(2);
    expect(onComplete.mock.calls[0][0].attemptId).toBe(
      onComplete.mock.calls[1][0].attemptId,
    );
  });

  it("shows an animated status while the saved result is pending", async () => {
    let resolveCompletion!: (result: {
      score: number;
      passed: boolean;
    }) => void;
    const onComplete = vi.fn(
      () =>
        new Promise<{ score: number; passed: boolean }>((resolve) => {
          resolveCompletion = resolve;
        }),
    );
    render(
      <AssetClassLearningAssessment
        questions={questions.slice(0, 1)}
        onComplete={onComplete}
      />,
    );

    await answerQuestion(0, true);
    fireEvent.click(screen.getByRole("button", { name: "Ver resultado" }));

    expect(
      screen.getByRole("status", { name: "Conferindo suas respostas" })
        .textContent,
    ).toContain("salvando seu resultado");
    expect(
      screen
        .getByRole("button", { name: "Salvando resultado…" })
        .hasAttribute("disabled"),
    ).toBe(true);

    resolveCompletion({ score: 10, passed: true });
    await screen.findByText("Você conquistou sua medalha!");
    expect(
      screen.queryByRole("status", { name: "Conferindo suas respostas" }),
    ).toBeNull();
  });

  it("keeps a permanent approval after a lower retry and restores it after reload", async () => {
    const onComplete = vi
      .fn()
      .mockResolvedValueOnce({ score: 10, passed: true })
      .mockResolvedValueOnce({
        score: 6,
        passed: false,
        bestScore: 10,
        coursePassed: true,
      });
    const { rerender } = render(
      <AssetClassLearningAssessment
        questions={questions}
        onComplete={onComplete}
      />,
    );

    for (const [index] of questions.entries()) {
      await answerQuestion(index, true);
      fireEvent.click(
        screen.getByRole("button", {
          name:
            index === questions.length - 1
              ? "Ver resultado"
              : "Próxima pergunta",
        }),
      );
    }
    await screen.findByText("Você conquistou sua medalha!");
    fireEvent.click(screen.getByRole("button", { name: "Refazer prova" }));

    for (const [index] of questions.entries()) {
      await answerQuestion(index, index < 3);
      fireEvent.click(
        screen.getByRole("button", {
          name:
            index === questions.length - 1
              ? "Ver resultado"
              : "Próxima pergunta",
        }),
      );
    }
    await screen.findByText(
      "A nota desta prova ficou abaixo de 7,0. Sua medalha continua no perfil.",
    );
    expect(screen.getByRole("status").textContent).toContain("6,0/10");
    expect(screen.getByRole("status").textContent).toContain(
      "Melhor nota aprovada: 10,0/10",
    );

    rerender(
      <AssetClassLearningAssessment
        questions={questions}
        initialResult={{
          score: 6,
          passed: true,
          attemptPassed: false,
          bestScore: 10,
        }}
      />,
    );
    expect(screen.getByRole("status").textContent).toContain(
      "Aprovação anterior preservada",
    );
    expect(screen.getByRole("status").textContent).toContain(
      "Melhor nota aprovada: 10,0/10",
    );
  });

  it("reshuffles the correct answer between question attempts without changing order while answering", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    render(<AssetClassLearningAssessment questions={questions.slice(0, 1)} />);

    await screen.findAllByRole("radio");
    const firstCorrectPosition = screen
      .getAllByRole("radio")
      .findIndex((radio) =>
        radio
          .closest("label")
          ?.textContent?.includes(questions[0].options[0].text),
      );
    await answerQuestion(0, false);
    const answeredCorrectPosition = screen
      .getAllByRole("radio")
      .findIndex((radio) =>
        radio
          .closest("label")
          ?.textContent?.includes(questions[0].options[0].text),
      );
    expect(answeredCorrectPosition).toBe(firstCorrectPosition);
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    const retryCorrectPosition = screen
      .getAllByRole("radio")
      .findIndex((radio) =>
        radio
          .closest("label")
          ?.textContent?.includes(questions[0].options[0].text),
      );
    expect(retryCorrectPosition).not.toBe(firstCorrectPosition);
  });
});

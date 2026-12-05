"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Check, PartyPopper, RotateCcw, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  shuffleLearningOptions,
  type ShuffledLearningOption,
} from "@/lib/asset-class-learning";

const progressMessages = {
  saving: "Salvando seu progresso…",
  saved: "Progresso salvo",
  unsaved:
    "O acerto continua aqui. Use Tentar salvar novamente para registrar o progresso.",
} as const;

type AssetClassLearningQuizProps = {
  question: string;
  options: {
    text: string;
    explanation: string;
  }[];
  correctOptionIndex: number;
  progressStatus?: keyof typeof progressMessages;
  onAnswered?: (
    correct: boolean | null,
    selectedOptionIndex?: number | null,
  ) => void;
};

export function AssetClassLearningQuiz({
  question,
  options,
  correctOptionIndex,
  progressStatus,
  onAnswered,
}: AssetClassLearningQuizProps) {
  const quizId = useId();
  const questionHeading = useRef<HTMLHeadingElement>(null);
  const retryButton = useRef<HTMLButtonElement>(null);
  const [revealAnswer, setRevealAnswer] = useState(false);
  const [shuffledOptions, setShuffledOptions] = useState<
    ShuffledLearningOption[]
  >(() =>
    options.map((option, sourceIndex) => ({
      ...option,
      sourceIndex,
      isCorrect: sourceIndex === correctOptionIndex,
    })),
  );
  const [optionsReady, setOptionsReady] = useState(false);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [submittedOption, setSubmittedOption] = useState<number | null>(null);
  const answered = submittedOption !== null;
  const correct =
    submittedOption !== null && shuffledOptions[submittedOption].isCorrect;

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      // The written order is not a previous attempt. Excluding it here
      // would make the first visible answer position impossible on entry.
      setShuffledOptions(shuffleLearningOptions(options, correctOptionIndex));
      setOptionsReady(true);
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [correctOptionIndex, options]);

  useLayoutEffect(() => {
    if (answered) retryButton.current?.focus({ preventScroll: true });
  }, [answered]);

  function submitAnswer() {
    if (selectedOption === null) return;
    setSubmittedOption(selectedOption);
    onAnswered?.(
      shuffledOptions[selectedOption].isCorrect,
      shuffledOptions[selectedOption].sourceIndex,
    );
  }

  function retry() {
    setShuffledOptions((previousOptions) =>
      shuffleLearningOptions(
        options,
        correctOptionIndex,
        Math.random,
        previousOptions.map((option) => option.sourceIndex),
      ),
    );
    setSelectedOption(null);
    setSubmittedOption(null);
    setRevealAnswer(false);
    onAnswered?.(null, null);
    questionHeading.current?.focus();
  }

  return (
    <section
      aria-labelledby={`${quizId}-title`}
      className="rounded-2xl bg-muted/40 p-4 sm:p-5"
    >
      <div className="mb-4">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Confira o que aprendeu
        </p>
        <h3
          ref={questionHeading}
          tabIndex={-1}
          id={`${quizId}-title`}
          className="mt-1 text-lg font-semibold"
        >
          {question}
        </h3>
      </div>

      {optionsReady ? (
        <RadioGroup
          aria-label="Escolha uma resposta"
          value={selectedOption === null ? "" : String(selectedOption)}
          onValueChange={(value) => setSelectedOption(Number(value))}
          disabled={answered}
          className="grid gap-2"
        >
          {shuffledOptions.map((option, index) => {
            const id = `${quizId}-answer-${index}`;
            const isSelected = selectedOption === index;
            const isCorrectOption = option.isCorrect;

            return (
              <label
                key={option.text}
                htmlFor={id}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm transition-colors focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 ${
                  answered && isCorrectOption
                    ? "border-status-success/50 bg-status-success/10 ring-1 ring-status-success/30"
                    : answered && isSelected
                      ? "border-status-danger/50 bg-status-danger/10 ring-1 ring-status-danger/30"
                      : isSelected
                        ? "border-primary/60 bg-primary/10 ring-1 ring-primary/40"
                        : "border-border/70 bg-background/80 hover:border-primary/45 hover:bg-primary/5 hover:shadow-sm"
                }`}
              >
                <RadioGroupItem
                  id={id}
                  value={String(index)}
                  className="mt-0.5 shrink-0"
                />
                <span>{option.text}</span>
              </label>
            );
          })}
        </RadioGroup>
      ) : (
        <div
          aria-hidden="true"
          className="grid gap-2"
          data-testid="answer-options-loading"
        >
          {options.map((option) => (
            <div
              key={option.text}
              className="h-11 animate-pulse rounded-lg border border-border/70 bg-muted/40"
            />
          ))}
        </div>
      )}

      {!answered ? (
        <Button
          type="button"
          className="mt-4 min-h-10 focus-visible:ring-2 focus-visible:ring-offset-2"
          disabled={selectedOption === null}
          onClick={submitAnswer}
        >
          Conferir resposta
        </Button>
      ) : (
        <>
          <div
            role="status"
            aria-live="polite"
            className={`mt-4 rounded-xl border p-4 ${
              correct
                ? "border-status-success/40 bg-status-success/10 shadow-sm"
                : "border-status-danger/40 bg-status-danger/10"
            }`}
          >
            <p className="flex items-center gap-2 font-semibold">
              {correct ? (
                <span className="relative grid size-8 shrink-0 place-items-center rounded-full bg-status-success/15 text-status-success">
                  <Check aria-hidden="true" className="size-5" />
                  <Sparkles
                    aria-hidden="true"
                    className="absolute -right-2 -top-2 size-3 motion-safe:animate-[ping_450ms_ease-out_1]"
                  />
                </span>
              ) : (
                <X aria-hidden="true" className="size-4 text-status-danger" />
              )}
              {correct ? "Boa! Você acertou" : "Quase lá"}
            </p>
            <p className="mt-2 text-sm leading-6 text-foreground">
              {shuffledOptions[submittedOption].explanation}
            </p>
            {correct && progressStatus && (
              <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-foreground">
                {progressStatus === "saved" && (
                  <PartyPopper aria-hidden="true" className="size-3.5" />
                )}
                {progressMessages[progressStatus]}
              </p>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              ref={retryButton}
              type="button"
              variant="outline"
              className="min-h-10 focus-visible:ring-2 focus-visible:ring-offset-2"
              onClick={retry}
            >
              <RotateCcw aria-hidden="true" className="size-4" />
              Tentar novamente
            </Button>
            {!correct && (
              <Button
                type="button"
                variant="ghost"
                className="min-h-10"
                aria-controls={`${quizId}-solution`}
                aria-expanded={revealAnswer}
                onClick={() => setRevealAnswer((open) => !open)}
              >
                {revealAnswer ? "Ocultar resposta" : "Ver resposta"}
              </Button>
            )}
          </div>
          {!correct && (
            <p
              id={`${quizId}-solution`}
              className="mt-2 text-sm text-foreground"
              aria-live="polite"
              hidden={!revealAnswer}
            >
              {revealAnswer && (
                <>
                  A resposta correta é:{" "}
                  <strong>
                    {shuffledOptions.find((option) => option.isCorrect)?.text}
                  </strong>
                </>
              )}
            </p>
          )}
        </>
      )}
    </section>
  );
}

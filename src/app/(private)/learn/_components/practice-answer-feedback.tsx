import { CircleCheck, Lightbulb } from "lucide-react";

export function PracticeAnswerFeedback({
  outcome,
  message,
}: {
  outcome: "correct" | "retry" | null;
  message: string;
}) {
  const correct = outcome === "correct";
  const Icon = correct ? CircleCheck : Lightbulb;

  return (
    <div role="status" aria-live="polite">
      {outcome ? (
        <div
          key={outcome}
          className={
            correct
              ? "flex items-start gap-2 rounded-lg border border-status-success/30 bg-status-success/10 p-3 text-sm motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-200"
              : "flex items-start gap-2 rounded-lg border border-primary/25 bg-primary/5 p-3 text-sm motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-150"
          }
        >
          <Icon
            aria-hidden="true"
            className={
              correct
                ? "mt-0.5 size-5 shrink-0 text-status-success"
                : "mt-0.5 size-5 shrink-0 text-primary"
            }
          />
          <p>
            <strong>{correct ? "Acertou!" : "Tente de novo."}</strong> {message}
          </p>
        </div>
      ) : null}
    </div>
  );
}

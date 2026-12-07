"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowUpRight, ChevronsRight, X } from "lucide-react";

import {
  achievementCatalog,
  type AchievementCode,
} from "@/lib/achievement-catalog";
import type { ReserveRecognition } from "@/lib/achievement-recognition";
import { AchievementWalkingHero, FarolScene } from "./farol-scene";
import { MilestoneSceneArt } from "./milestone-scene-art";
import styles from "./celebration-stage.module.css";

interface CelebrationStageProps {
  achievement: AchievementCode;
  recognition?: ReserveRecognition;
  onDismiss: () => void;
  onViewAchievements: () => void;
  onReveal?: () => void;
  onSkip?: () => void;
}

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";

export function CelebrationStage({
  achievement,
  recognition = "crossing",
  onDismiss,
  onViewAchievements,
  onReveal,
  onSkip,
}: CelebrationStageProps) {
  const id = useId();
  const {
    title: publicTitle,
    revealMs,
    durationMs,
  } = achievementCatalog[achievement];
  const title =
    achievement === "reserve-lighthouse"
      ? "Reserva de emergência concluída"
      : publicTitle;
  const announcement =
    achievement === "reserve-lighthouse" && recognition === "first-verified"
      ? "Conquista desbloqueada: sua reserva de emergência já atingiu a meta registrada."
      : `Conquista desbloqueada: ${title}.`;
  const [phase, setPhase] = useState<"opening" | "revealed" | "final">(
    "opening",
  );
  const action = useRef<HTMLButtonElement>(null);
  const revealHandled = useRef(false);
  const [skipped, setSkipped] = useState(false);
  useEffect(() => {
    if (phase !== "opening" && !revealHandled.current) {
      revealHandled.current = true;
      onReveal?.();
    }
  }, [onReveal, phase]);

  useEffect(() => {
    const motion = window.matchMedia(reducedMotionQuery);
    const stopAnimations = () => {
      if (motion.matches) setPhase("final");
    };
    stopAnimations();
    motion.addEventListener("change", stopAnimations);
    const reveal = window.setTimeout(
      () =>
        setPhase((current) => (current === "opening" ? "revealed" : current)),
      revealMs,
    );
    const finish = window.setTimeout(() => setPhase("final"), durationMs);
    return () => {
      motion.removeEventListener("change", stopAnimations);
      window.clearTimeout(reveal);
      window.clearTimeout(finish);
    };
  }, [durationMs, revealMs]);

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        !event.isComposing
      ) {
        onDismiss();
      }
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onDismiss]);

  function skip() {
    revealHandled.current = true;
    onSkip?.();
    setSkipped(true);
    setPhase("final");
    // Move focus only on explicit activation; nothing takes focus on entry.
    // The button is already mounted so reduced-motion and keyboard paths agree.
    requestAnimationFrame(() => action.current?.focus());
  }

  const revealed = phase !== "opening";
  const finished = phase === "final";

  return (
    <section
      className={styles.stage}
      data-phase={phase}
      aria-label="Celebração de conquista"
      data-testid="achievement-celebration-stage"
    >
      <div className={styles.controls}>
        <button
          type="button"
          className={styles.skip}
          data-finished={finished}
          tabIndex={finished ? -1 : 0}
          onClick={skip}
        >
          <ChevronsRight aria-hidden="true" />
          Pular
        </button>
        <button
          type="button"
          className={styles.close}
          aria-label="Fechar celebração"
          onClick={onDismiss}
        >
          <X aria-hidden="true" />
        </button>
      </div>
      {achievement === "reserve-lighthouse" ? (
        <FarolScene id={id} phase={phase} still={skipped} />
      ) : (
        <div
          className={styles.illustration}
          data-phase={phase}
          aria-hidden="true"
        >
          <div className={styles.milestoneArt}>
            <MilestoneSceneArt achievement={achievement} phase={phase} />
          </div>
          <AchievementWalkingHero id={id} standard />
        </div>
      )}
      <div className={styles.copy} aria-hidden={!revealed}>
        <h2>{title}</h2>
      </div>
      <span className={styles.onlyReader} role="status" aria-live="polite">
        {revealed ? announcement : ""}
      </span>
      <button
        ref={action}
        type="button"
        className={styles.action}
        onClick={onViewAchievements}
        disabled={!finished}
        aria-hidden={!finished}
      >
        Ver minhas conquistas
        <ArrowUpRight aria-hidden="true" />
      </button>
    </section>
  );
}

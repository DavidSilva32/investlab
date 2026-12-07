"use client";

import { useEffect, useRef, type RefObject } from "react";

const achievementEvidenceUpdated = "investlab:achievement-evidence-updated";

export function notifyAchievementEvidenceUpdated() {
  window.dispatchEvent(new Event(achievementEvidenceUpdated));
}

export type AchievementEvaluationScope = {
  owner: string;
  attempted: boolean;
  retryOnOnline: boolean;
};

export function useAutomaticAchievementEvaluation({
  accountId,
  enabled,
  onEarned,
  sessionRef,
}: {
  accountId: string | null | undefined;
  enabled: boolean;
  onEarned: () => void;
  sessionRef?: RefObject<AchievementEvaluationScope | null>;
}): void {
  const earnedCallback = useRef(onEarned);
  useEffect(() => {
    earnedCallback.current = onEarned;
  }, [onEarned]);

  useEffect(() => {
    if (!enabled || !accountId) return;

    const owner = accountId;
    const controller = new AbortController();
    const { signal } = controller;
    let inFlight = false;
    let hasNewEvidence = false;
    const existing = sessionRef?.current;
    const lifecycle =
      existing?.owner === owner
        ? existing
        : { owner, attempted: false, retryOnOnline: false };
    if (sessionRef) sessionRef.current = lifecycle;

    async function evaluate() {
      if (signal.aborted || inFlight) return;
      if (!navigator.onLine) {
        lifecycle.retryOnOnline = true;
        return;
      }

      inFlight = true;
      hasNewEvidence = false;
      lifecycle.attempted = true;
      lifecycle.retryOnOnline = false;
      try {
        const response = await fetch("/api/portfolio/achievements/evaluate", {
          method: "POST",
          cache: "no-store",
          headers: { "x-portfolio-expected-owner": owner },
          signal,
        });
        if (!response.ok) throw new Error("Achievement evaluation unavailable");
        const { earned }: { earned: boolean } = await response.json();
        if (signal.aborted) return;
        // A normal queue read can also recover an award after a lost response.
        if (earned === true) earnedCallback.current();
      } catch {
        if (!signal.aborted) lifecycle.retryOnOnline = true;
      } finally {
        inFlight = false;
        if (hasNewEvidence) void evaluate();
      }
    }

    function onEvidence() {
      hasNewEvidence = true;
      void evaluate();
    }
    function onOnline() {
      if (lifecycle.retryOnOnline) void evaluate();
    }
    window.addEventListener(achievementEvidenceUpdated, onEvidence);
    window.addEventListener("online", onOnline);

    // Allow an immediately disposed host (including Strict Mode's effect
    // replay) to cancel before the POST is sent.
    queueMicrotask(() => {
      if (!lifecycle.attempted) void evaluate();
    });
    return () => {
      window.removeEventListener(achievementEvidenceUpdated, onEvidence);
      window.removeEventListener("online", onOnline);
      if (inFlight) lifecycle.attempted = false;
      controller.abort();
    };
  }, [accountId, enabled, sessionRef]);
}

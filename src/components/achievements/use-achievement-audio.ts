"use client";

import { useCallback, useEffect, useRef } from "react";
import {
  createAchievementChimePlayer,
  type AchievementChimeKind,
} from "@/lib/achievement-chimes";

export function useAchievementAudio(accountId: string, available: boolean) {
  const player = useRef<ReturnType<typeof createAchievementChimePlayer> | null>(
    null,
  );
  const stop = useCallback(() => player.current?.stop(), []);

  useEffect(() => {
    if (!available) return;
    // An ordinary trusted interaction can wake Web Audio on browsers that
    // block autoplay. It never triggers a chime on its own.
    const prime = (event: Event) => {
      if (event.isTrusted) {
        (player.current ??= createAchievementChimePlayer()).prime();
      }
    };
    for (const event of ["pointerdown", "pointerup", "keydown"]) {
      window.addEventListener(event, prime, true);
    }
    return () => {
      for (const event of ["pointerdown", "pointerup", "keydown"]) {
        window.removeEventListener(event, prime, true);
      }
      player.current?.dispose();
      player.current = null;
    };
  }, [accountId, available]);

  function play(code: AchievementChimeKind) {
    if (available)
      (player.current ??= createAchievementChimePlayer()).play(code);
  }

  return { play, stop };
}

"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  createAchievementChimePlayer,
  type AchievementChimeKind,
} from "@/lib/achievement-chimes";

const soundChanged = "investlab:achievement-sound-changed";
const silentInitialValue = () => false;

export function useAchievementAudio(accountId: string, available: boolean) {
  const key = `investlab:achievement-sound:${accountId}`;
  const [fallback, setFallback] = useState<{
    key: string;
    value: boolean;
  } | null>(null);
  const player = useRef<ReturnType<typeof createAchievementChimePlayer> | null>(
    null,
  );
  const stop = useCallback(() => player.current?.stop(), []);

  const read = useCallback(() => {
    if (!available) return false;
    try {
      return window.localStorage.getItem(key) === "on";
    } catch {
      // A tab with denied storage can still choose without persisting.
      return null;
    }
  }, [available, key]);

  const subscribe = useCallback(
    (notify: () => void) => {
      if (!available) return () => {};
      const onStorage = (event: StorageEvent) => {
        if (event.key === key || event.key === null) notify();
      };
      window.addEventListener("storage", onStorage);
      window.addEventListener(soundChanged, notify);
      return () => {
        window.removeEventListener("storage", onStorage);
        window.removeEventListener(soundChanged, notify);
      };
    },
    [available, key],
  );
  const stored = useSyncExternalStore(subscribe, read, silentInitialValue);
  const soundEnabled =
    available && (stored ?? (fallback?.key === key && fallback.value));

  useEffect(() => stop, [available, key, stop]);
  useEffect(() => {
    if (!soundEnabled) stop();
  }, [soundEnabled, stop]);

  function setSoundEnabled(value: boolean) {
    if (!available) return;
    setFallback({ key, value });
    try {
      window.localStorage.setItem(key, value ? "on" : "off");
      window.dispatchEvent(new Event(soundChanged));
    } catch {
      // The browser's storage policy never blocks this tab's preference.
    }
  }

  function play(code: AchievementChimeKind, example = false) {
    if (!available || (!example && !soundEnabled)) return;
    void (player.current ??= createAchievementChimePlayer()).play(code);
  }

  return { soundEnabled, setSoundEnabled, play, stop };
}

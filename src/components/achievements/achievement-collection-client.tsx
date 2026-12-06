"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { ReserveRecognition } from "@/lib/achievement-recognition";
import { useAchievementExperience } from "./achievement-host";
import {
  PrivateAchievementCollection,
  type PrivateAchievementCode,
  type PrivateAchievementCollectionItem,
} from "./private-achievement-collection";

type CollectionItem = PrivateAchievementCollectionItem & {
  recognition?: ReserveRecognition;
};

export function AchievementCollectionClient() {
  const experience = useAchievementExperience();
  const allowed = experience !== null;
  const [items, setItems] = useState<CollectionItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [replayPending, setReplayPending] = useState(false);
  const [replayFailed, setReplayFailed] = useState(false);
  const [framePending, setFramePending] = useState(false);
  const [frameError, setFrameError] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (!allowed) return;
    const controller = new AbortController();
    void fetch("/api/portfolio/achievements/collection", {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Collection unavailable");
        const data = (await response.json()) as { items: CollectionItem[] };
        if (!controller.signal.aborted) setItems(data.items);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [allowed, refresh]);

  if (!experience) return <p>Conquistas indisponíveis nesta sessão.</p>;
  const { replay, setFrame, soundEnabled, setSoundEnabled, playExample } =
    experience;
  async function selectScene(code: PrivateAchievementCode) {
    const item = items?.find((badge) => badge.code === code);
    if (!item || replayPending) return;
    setReplayPending(true);
    setReplayFailed(false);
    const started = await replay(code, item.recognition);
    if (!started) setReplayFailed(true);
    setReplayPending(false);
  }

  async function changeFrame(value: boolean) {
    setFramePending(true);
    setFrameError(false);
    try {
      await setFrame(value);
      setItems((old) =>
        old!.map((item) =>
          item.code === "reserve-lighthouse"
            ? { ...item, frameEnabled: value }
            : item,
        ),
      );
    } catch {
      setFrameError(true);
    } finally {
      setFramePending(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      {failed ? (
        <PrivateAchievementCollection
          headingId="conquistas-title"
          state="error"
          onRetry={() => {
            setFailed(false);
            setItems(null);
            setRefresh((count) => count + 1);
          }}
        />
      ) : !items ? (
        <PrivateAchievementCollection
          headingId="conquistas-title"
          state="loading"
        />
      ) : !items.length ? (
        <PrivateAchievementCollection
          headingId="conquistas-title"
          state="empty"
        />
      ) : (
        <PrivateAchievementCollection
          headingId="conquistas-title"
          state="ready"
          items={items}
          onReplay={(code) => void selectScene(code)}
          replayPending={replayPending}
          onFrameChange={(value) => void changeFrame(value)}
          framePending={framePending}
          frameError={frameError}
        />
      )}
      {replayFailed && (
        <p role="status" className="text-sm text-muted-foreground">
          Não foi possível rever a celebração agora. Tente novamente.
        </p>
      )}
      <section
        aria-labelledby="conquistas-som-title"
        className="space-y-2 rounded-xl border p-4"
      >
        <h3 id="conquistas-som-title" className="font-semibold">
          Som das conquistas
        </h3>
        <p className="text-sm text-muted-foreground">
          Desligado por padrão. A preferência vale para sua conta neste
          navegador.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            className="min-h-11"
            variant="outline"
            aria-pressed={soundEnabled}
            onClick={() => setSoundEnabled(!soundEnabled)}
          >
            {soundEnabled ? "Som ativado" : "Som desativado"}
          </Button>
          <Button
            type="button"
            className="min-h-11"
            variant="ghost"
            onClick={playExample}
          >
            Ouvir exemplo
          </Button>
        </div>
      </section>
    </div>
  );
}

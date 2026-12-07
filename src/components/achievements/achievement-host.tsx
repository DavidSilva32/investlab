"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { Award } from "lucide-react";
import {
  isAchievementCode,
  type AchievementCode,
} from "@/lib/achievement-catalog";
import { useAchievementAudio } from "./use-achievement-audio";
import {
  useAutomaticAchievementEvaluation,
  type AchievementEvaluationScope,
} from "./use-automatic-achievement-evaluation";
import type { ReserveRecognition } from "@/lib/achievement-recognition";
import { Button } from "@/components/ui/button";

type Stage = typeof import("./celebration-stage").CelebrationStage;

const endpoint = "/api/portfolio/achievements";
const wakeEvent = "investlab:achievements-updated";
const savedBalanceEvent = "investlab:reserve-balance-saved";
const shieldId = "farol-da-reserva";
const reservePath = `/carteira?panel=objectives&objective=reserve#${shieldId}`;

type AchievementStatus = {
  earned: boolean;
  pending: boolean;
  frameEnabled: boolean;
};

const deliveryStorageKey = (accountId: string) =>
  `investlab:achievement-delivery:${accountId}`;

function readDeliveryKey(accountId: string) {
  try {
    const stored = window.sessionStorage.getItem(deliveryStorageKey(accountId));
    return stored &&
      /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
        stored,
      )
      ? stored
      : null;
  } catch {
    return null;
  }
}

function storeDeliveryKey(accountId: string, deliveryKey: string | null) {
  try {
    if (deliveryKey) {
      window.sessionStorage.setItem(deliveryStorageKey(accountId), deliveryKey);
    } else {
      window.sessionStorage.removeItem(deliveryStorageKey(accountId));
    }
  } catch {
    // The current tab can still recover through its in-memory key.
  }
}

const StatusContext = createContext<{
  earned: boolean;
  frameEnabled: boolean;
  setFrame: (enabled: boolean) => Promise<void>;
} | null>(null);

type AchievementExperience = {
  replay: (
    code: AchievementCode,
    recognition?: ReserveRecognition,
  ) => Promise<boolean>;
  setFrame: (enabled: boolean) => Promise<void>;
};
const ExperienceContext = createContext<AchievementExperience | null>(null);

export function useAchievementExperience() {
  return useContext(ExperienceContext);
}

export function notifyAchievementsUpdated() {
  window.dispatchEvent(new Event(wakeEvent));
}

export function notifyReserveBalanceSaved() {
  window.dispatchEvent(new Event(savedBalanceEvent));
}

const blockingSelector =
  '[role="dialog"],[role="alertdialog"],[role="menu"],[data-chat-open="true"],[data-achievement-blocker="true"],[aria-describedby~="cookie-consent-description"],main [aria-busy="true"]';

function isVisible(element: Element) {
  return (
    // aria-hidden alone does not hide a visual overlay. Radix may temporarily
    // hide the cookie banner from assistive technology while a Sheet closes.
    !element.closest('[hidden],[inert],[data-state="closed"]') &&
    getComputedStyle(element).display !== "none" &&
    getComputedStyle(element).visibility !== "hidden"
  );
}

function isBlocked(dirtyForms: Set<HTMLFormElement>) {
  if (document.visibilityState === "hidden" || !document.hasFocus())
    return true;
  const activeEditor = document.activeElement?.closest(
    'form,input,select,textarea,[contenteditable="true"],[role="combobox"]',
  );
  if (activeEditor && isVisible(activeEditor)) return true;
  for (const form of dirtyForms) {
    if (!form.isConnected) dirtyForms.delete(form);
    else if (isVisible(form)) return true;
  }
  return Array.from(document.querySelectorAll(blockingSelector)).some(
    isVisible,
  );
}

function focusReward() {
  const target = document.getElementById(shieldId);
  if (!target) return false;
  target.focus({ preventScroll: true });
  target.scrollIntoView?.({ block: "nearest" });
  return true;
}

function afterFrame(callback: () => void) {
  const frame = window.requestAnimationFrame(callback);
  return () => window.cancelAnimationFrame(frame);
}

export function AchievementHost({
  accountId,
  enabled,
  mobileMenuOpen,
  deliveryRef,
  evaluationSession,
  children,
}: {
  accountId: string;
  enabled: boolean;
  mobileMenuOpen: boolean;
  deliveryRef: RefObject<string | null>;
  evaluationSession?: RefObject<AchievementEvaluationScope | null>;
  children: ReactNode;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<AchievementStatus | null>(null);
  const [Scene, setScene] = useState<Stage | null>(null);
  const [recognition, setRecognition] = useState<ReserveRecognition>();
  const [sceneCode, setSceneCode] =
    useState<AchievementCode>("reserve-lighthouse");
  const audio = useAchievementAudio(accountId, enabled);
  const stopSound = audio.stop;
  const [stageStarted, setStageStarted] = useState(false);
  const [blocked, setBlocked] = useState(true);
  const [wake, setWake] = useState(0);
  const [readyToClaim, setReadyToClaim] = useState(false);
  const [moreQueued, setMoreQueued] = useState(false);
  const [retryAfterWake, setRetryAfterWake] = useState(-1);
  const [connectionReady, setConnectionReady] = useState(false);
  const dirtyForms = useRef(new Set<HTMLFormElement>());
  const requestInFlight = useRef(false);
  const scope = useRef<AbortController | null>(null);
  useAutomaticAchievementEvaluation({
    accountId,
    enabled,
    onEarned: notifyAchievementsUpdated,
    sessionRef: evaluationSession,
  });

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    scope.current = controller;
    deliveryRef.current ??= readDeliveryKey(accountId);
    return () => controller.abort();
  }, [accountId, deliveryRef, enabled]);

  useEffect(() => {
    if (!enabled) return;
    const localDirtyForms = dirtyForms.current;
    const scan = () => setBlocked(isBlocked(localDirtyForms));
    const observer = new MutationObserver(scan);
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: [
        "hidden",
        "inert",
        "aria-hidden",
        "aria-busy",
        "data-state",
        "role",
        "data-chat-open",
        "data-achievement-blocker",
      ],
      childList: true,
      subtree: true,
    });
    const reset = (event: Event) => {
      if (event.target instanceof HTMLFormElement)
        localDirtyForms.delete(event.target);
      scan();
    };
    const dirty = (event: Event) => {
      const form =
        event.target instanceof Element ? event.target.closest("form") : null;
      if (form) localDirtyForms.add(form);
      scan();
    };
    const wakeQueue = () => {
      scan();
      setWake((previous) => previous + 1);
    };
    const savedBalance = () => {
      const editor = document.querySelector<HTMLFormElement>(
        '[data-achievement-reserve-form="true"]',
      );
      if (editor) localDirtyForms.delete(editor);
      scan();
    };
    document.addEventListener("focusin", scan);
    document.addEventListener("focusout", scan);
    document.addEventListener("change", dirty);
    document.addEventListener("input", dirty);
    document.addEventListener("reset", reset);
    document.addEventListener("visibilitychange", wakeQueue);
    window.addEventListener("blur", scan);
    window.addEventListener("focus", wakeQueue);
    window.addEventListener("online", wakeQueue);
    window.addEventListener(wakeEvent, wakeQueue);
    window.addEventListener(savedBalanceEvent, savedBalance);
    scan();
    return () => {
      observer.disconnect();
      document.removeEventListener("focusin", scan);
      document.removeEventListener("focusout", scan);
      document.removeEventListener("change", dirty);
      document.removeEventListener("input", dirty);
      document.removeEventListener("reset", reset);
      document.removeEventListener("visibilitychange", wakeQueue);
      window.removeEventListener("blur", scan);
      window.removeEventListener("focus", wakeQueue);
      window.removeEventListener("online", wakeQueue);
      window.removeEventListener(wakeEvent, wakeQueue);
      window.removeEventListener(savedBalanceEvent, savedBalance);
      localDirtyForms.clear();
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void fetch(endpoint, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const body = (await response.json()) as AchievementStatus;
        if (!controller.signal.aborted) {
          setStatus(body);
          setReadyToClaim(body.pending || deliveryRef.current !== null);
          setConnectionReady(true);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [deliveryRef, enabled, wake]);

  useEffect(() => {
    if (
      !enabled ||
      !connectionReady ||
      !readyToClaim ||
      moreQueued ||
      Scene ||
      mobileMenuOpen ||
      blocked ||
      wake <= retryAfterWake ||
      requestInFlight.current
    ) {
      return;
    }
    const signal = scope.current!.signal;
    return afterFrame(() => {
      requestInFlight.current = true;
      void import("./celebration-stage")
        .then(async ({ CelebrationStage }) => {
          // Do not claim if lazy media fails or an overlay opens during loading.
          if (signal.aborted || isBlocked(dirtyForms.current)) return;
          const deliveryKey = (deliveryRef.current ??= crypto.randomUUID());
          storeDeliveryKey(accountId, deliveryKey);
          const response = await fetch(endpoint, {
            method: "POST",
            cache: "no-store",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ deliveryKey }),
            signal,
          });
          if (!response.ok) throw new Error("Entrega indisponível");
          const body = (await response.json()) as {
            achievement: string | null;
            recognition?: ReserveRecognition;
            morePending?: boolean;
          };
          if (signal.aborted) return;
          setReadyToClaim(false);
          setMoreQueued(body.morePending === true);
          if (
            typeof body.achievement === "string" &&
            isAchievementCode(body.achievement)
          ) {
            setSceneCode(body.achievement);
            setRecognition(body.recognition);
            setScene(() => CelebrationStage);
          } else {
            deliveryRef.current = null;
            storeDeliveryKey(accountId, null);
          }
        })
        .catch(() => {
          if (!signal.aborted) setRetryAfterWake(wake);
        })
        .finally(() => {
          requestInFlight.current = false;
        });
    });
  }, [
    accountId,
    blocked,
    connectionReady,
    deliveryRef,
    enabled,
    mobileMenuOpen,
    moreQueued,
    readyToClaim,
    retryAfterWake,
    Scene,
    wake,
  ]);

  useEffect(() => {
    if (!enabled || !moreQueued || Scene) return;
    // Let the normal page settle before another independently earned scene.
    const timeout = window.setTimeout(() => {
      setMoreQueued(false);
      setReadyToClaim(true);
    }, 900);
    return () => window.clearTimeout(timeout);
  }, [enabled, moreQueued, Scene]);

  const visible = enabled && !blocked && !mobileMenuOpen;
  useEffect(() => {
    if (!Scene || !visible) return;
    // Keep a lost-response token across authenticated route changes until
    // we can show the stage, not just until its response arrives.
    return afterFrame(() => {
      deliveryRef.current = null;
      storeDeliveryKey(accountId, null);
      setStageStarted(true);
    });
  }, [accountId, deliveryRef, Scene, visible]);

  const setFrame = useCallback(async (frameEnabled: boolean) => {
    const signal = scope.current!.signal;
    const response = await fetch(endpoint, {
      method: "PATCH",
      cache: "no-store",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ frameEnabled }),
      signal,
    });
    if (!response.ok) throw new Error("Moldura indisponível");
    if (!signal.aborted) {
      setStatus((previous) => ({ ...previous!, frameEnabled }));
    }
  }, []);

  async function replay(code: AchievementCode, origin?: ReserveRecognition) {
    if (
      !enabled ||
      Scene ||
      mobileMenuOpen ||
      requestInFlight.current ||
      isBlocked(dirtyForms.current)
    )
      return false;
    const signal = scope.current!.signal;
    requestInFlight.current = true;
    try {
      const { CelebrationStage } = await import("./celebration-stage");
      if (signal.aborted || isBlocked(dirtyForms.current)) return false;
      setRecognition(origin);
      setSceneCode(code);
      setScene(() => CelebrationStage);
      return true;
    } catch {
      return false;
    } finally {
      requestInFlight.current = false;
    }
  }

  useEffect(() => {
    if (!visible) stopSound();
  }, [stopSound, visible]);

  function dismiss() {
    stopSound();
    setScene(null);
    setStageStarted(false);
  }

  function viewAchievement() {
    dismiss();
    if (
      sceneCode !== "reserve-lighthouse" ||
      window.location.pathname === "/conquistas"
    ) {
      const title = document.getElementById("conquistas-title");
      if (title) title.focus();
      else router.push("/conquistas");
      return;
    }
    if (focusReward()) return;
    if (window.location.pathname === "/carteira") {
      window.history.pushState(null, "", reservePath);
      window.dispatchEvent(new PopStateEvent("popstate"));
    } else {
      router.push(reservePath);
    }
  }

  return (
    <StatusContext.Provider
      value={enabled && status ? { ...status, setFrame } : null}
    >
      <ExperienceContext.Provider
        value={
          enabled
            ? {
                replay,
                setFrame,
              }
            : null
        }
      >
        {children}
      </ExperienceContext.Provider>
      {enabled && Scene && stageStarted && (
        <div hidden={!visible}>
          <Scene
            achievement={sceneCode}
            recognition={recognition}
            onDismiss={() => {
              if (visible) dismiss();
            }}
            onReveal={() => {
              if (visible) audio.play(sceneCode);
            }}
            onSkip={stopSound}
            onViewAchievements={viewAchievement}
          />
        </div>
      )}
    </StatusContext.Provider>
  );
}

export function useReserveAchievementFrame() {
  const status = useContext(StatusContext);
  return status?.earned === true && status.frameEnabled;
}

export function ReserveAchievement() {
  const status = useContext(StatusContext);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const earned = status?.earned === true;

  useEffect(() => {
    if (!earned || window.location.hash !== `#${shieldId}`) return;
    return afterFrame(() => {
      focusReward();
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname + window.location.search,
      );
    });
  }, [earned]);

  if (!earned || !status) return null;

  async function toggleFrame() {
    setSaving(true);
    setError(false);
    try {
      await status!.setFrame(!status!.frameEnabled);
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-labelledby="reserve-achievement-title"
      id={shieldId}
      tabIndex={-1}
      className="space-y-2 rounded-xl border border-amber-500/35 p-4 focus-visible:ring-2 focus-visible:ring-ring"
    >
      <h3
        id="reserve-achievement-title"
        className="flex items-center gap-2 font-semibold"
      >
        <Award
          aria-hidden="true"
          className="size-5 text-amber-700 dark:text-amber-300"
        />
        Farol da Reserva
      </h3>
      <p className="text-sm text-muted-foreground">
        Você alcançou a meta da Reserva. A moldura decorativa é opcional.
      </p>
      <Button
        type="button"
        variant="outline"
        className="min-h-11"
        disabled={saving}
        aria-pressed={status.frameEnabled}
        onClick={() => void toggleFrame()}
      >
        {status.frameEnabled ? "Remover moldura" : "Usar moldura"}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          Não foi possível atualizar a moldura. Tente novamente.
        </p>
      )}
    </section>
  );
}

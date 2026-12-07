"use client";

import { useId } from "react";
import {
  CalendarCheck,
  Compass,
  Layers,
  Lightbulb,
  LockKeyhole,
  Play,
  Sparkles,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { AchievementProgress } from "@/lib/achievement-progress";

const badges = {
  "reserve-lighthouse": {
    name: "Farol da Reserva",
    requirement: "Atingir a meta da reserva",
    description: "Seu saldo observado atingiu a meta registrada da reserva.",
    icon: Lightbulb,
    colors:
      "border-amber-800/20 bg-amber-500/15 text-amber-900 dark:border-amber-300/25 dark:text-amber-200",
  },
  "first-month-reviewed": {
    name: "Primeiro mês conferido",
    requirement: "Conferir um mês",
    description: "Você concluiu sua primeira conferência mensal.",
    icon: CalendarCheck,
    colors:
      "border-sky-800/20 bg-sky-500/15 text-sky-900 dark:border-sky-300/25 dark:text-sky-200",
  },
  "wealth-10000": {
    name: "Primeira base",
    requirement: "R$ 10 mil",
    description: "R$ 10 mil de patrimônio registrado.",
    icon: Layers,
    colors:
      "border-teal-800/20 bg-teal-500/15 text-teal-900 dark:border-teal-300/25 dark:text-teal-200",
  },
  "wealth-50000": {
    name: "Novos horizontes",
    requirement: "R$ 50 mil",
    description: "R$ 50 mil de patrimônio registrado.",
    icon: Compass,
    colors:
      "border-blue-800/20 bg-blue-500/15 text-blue-900 dark:border-blue-300/25 dark:text-blue-200",
  },
  "wealth-100000": {
    name: "A constelação",
    requirement: "R$ 100 mil",
    description: "R$ 100 mil de patrimônio registrado.",
    icon: Sparkles,
    colors:
      "border-indigo-800/20 bg-indigo-500/15 text-indigo-900 dark:border-indigo-300/25 dark:text-indigo-200",
  },
} as const;

export type PrivateAchievementCode = keyof typeof badges;

export type PrivateAchievementCollectionItem = Readonly<{
  code: PrivateAchievementCode;
  earnedAt: string;
  frameEnabled?: boolean;
}>;

export type PrivateAchievementCollectionProps = (
  | { state: "loading" | "empty" }
  | { state: "error"; onRetry?: () => void }
  | {
      state: "ready";
      items: readonly PrivateAchievementCollectionItem[];
      onReplay: (code: PrivateAchievementCode) => void;
      replayPending?: boolean;
      onFrameChange?: (enabled: boolean) => void;
      framePending?: boolean;
      frameError?: boolean;
    }
) & { headingId?: string; progress?: AchievementProgress };

const dateInSaoPaulo = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "long",
  timeZone: "America/Sao_Paulo",
});

function EarnedDate({
  earnedAt,
}: Pick<PrivateAchievementCollectionItem, "earnedAt">) {
  // An explicit time zone prevents server or browser local time from inventing the day.
  const date = new Date(earnedAt);
  if (
    !/^\d{4}-\d{2}-\d{2}T/.test(earnedAt) ||
    !/(?:Z|[+-]\d{2}:\d{2})$/i.test(earnedAt) ||
    !Number.isFinite(date.getTime())
  ) {
    return <span>Data de desbloqueio indisponível</span>;
  }
  return (
    <time dateTime={date.toISOString()}>{dateInSaoPaulo.format(date)}</time>
  );
}

function CollectionEmpty() {
  return (
    <div className="space-y-2 rounded-xl border bg-card p-4 text-card-foreground sm:p-6">
      <p className="font-medium">Nenhuma conquista ainda</p>
      <p className="text-sm text-muted-foreground">
        Ao confirmar um marco seu, o selo aparecerá aqui.
      </p>
    </div>
  );
}

function LockedAchievements({
  codes,
  progress,
}: {
  codes: readonly PrivateAchievementCode[];
  progress?: AchievementProgress;
}) {
  return (
    <section aria-label="Próximas conquistas" className="space-y-3">
      <h3 className="font-semibold">Próximas conquistas</h3>
      <ul className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {codes.map((code) => {
          const badge = badges[code];
          const value = progress?.[code];
          const known =
            typeof value === "number" &&
            Number.isInteger(value) &&
            value >= 0 &&
            value <= 100;
          return (
            <li
              key={code}
              className="min-w-0 space-y-3 rounded-xl border bg-card p-4"
            >
              <div className="flex min-w-0 items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                  <LockKeyhole size={18} aria-hidden="true" />
                </span>
                <div className="min-w-0 space-y-1">
                  <h4 className="font-medium [overflow-wrap:anywhere]">
                    {badge.name}
                  </h4>
                  <p className="text-xs text-muted-foreground">
                    {badge.requirement} · Bloqueada
                  </p>
                </div>
              </div>
              {known ? (
                <>
                  <progress
                    aria-label={`Progresso: ${badge.name}`}
                    className="block h-2 w-full accent-primary"
                    max={100}
                    value={value}
                  />
                  <p className="text-sm text-muted-foreground">
                    {value === 100
                      ? "Meta atingida nos registros"
                      : `Faltam ${100 - value}%`}
                  </p>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {code === "first-month-reviewed"
                    ? "Conclua a conferência de um mês."
                    : "Progresso indisponível com os dados atuais."}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function PrivateAchievementCollection(
  props: PrivateAchievementCollectionProps,
) {
  const fallbackTitleId = useId();
  const titleId = props.headingId ?? fallbackTitleId;
  const frameErrorId = useId();
  const unlocked =
    props.state === "ready"
      ? [...new Map(props.items.map((item) => [item.code, item])).values()]
      : [];
  const locked = (Object.keys(badges) as PrivateAchievementCode[]).filter(
    (code) => !unlocked.some((item) => item.code === code),
  );

  return (
    <section aria-labelledby={titleId} className="space-y-4">
      <header className="space-y-1">
        <h2
          id={titleId}
          tabIndex={-1}
          className="text-xl font-semibold tracking-tight"
        >
          Minhas conquistas
        </h2>
        <p className="text-sm text-muted-foreground">
          Seus selos ficam só na sua conta.
        </p>
      </header>

      {props.state === "loading" && (
        <div role="status" className="rounded-xl border bg-card p-4 sm:p-6">
          <p className="text-sm text-muted-foreground">
            Carregando conquistas…
          </p>
          <Skeleton
            aria-hidden="true"
            className="mt-3 h-20 w-full max-w-sm motion-reduce:animate-none"
          />
        </div>
      )}
      {(props.state === "empty" ||
        (props.state === "ready" && unlocked.length === 0)) && (
        <CollectionEmpty />
      )}
      {props.state === "error" && (
        <div className="space-y-3 rounded-xl border bg-card p-4 sm:p-6">
          <p role="alert" className="text-sm text-muted-foreground">
            Não foi possível carregar suas conquistas.
          </p>
          {props.onRetry && (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={props.onRetry}
            >
              Tentar novamente
            </Button>
          )}
        </div>
      )}
      {props.state === "ready" && unlocked.length > 0 && (
        <ul
          aria-label="Conquistas desbloqueadas"
          className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3"
        >
          {unlocked.map((item) => {
            const badge = badges[item.code];
            const Icon = badge.icon;
            const changeFrame = props.onFrameChange;
            return (
              <li
                key={item.code}
                className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    className={cn(
                      "grid size-11 shrink-0 place-items-center rounded-xl border",
                      badge.colors,
                    )}
                  >
                    <Icon size={20} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 space-y-1">
                    <h3 className="font-semibold [overflow-wrap:anywhere]">
                      {badge.name}
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      {badge.description}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      <EarnedDate earnedAt={item.earnedAt} />
                    </p>
                  </div>
                </div>
                <div className="mt-auto space-y-3">
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 w-full justify-start"
                    disabled={props.replayPending}
                    aria-label={`Rever celebração: ${badge.name}`}
                    onClick={() => props.onReplay(item.code)}
                  >
                    <Play aria-hidden="true" />
                    Rever celebração
                  </Button>
                  {item.code === "reserve-lighthouse" && changeFrame && (
                    <div className="space-y-2 border-t pt-3">
                      <Button
                        type="button"
                        variant="outline"
                        role="switch"
                        aria-checked={item.frameEnabled === true}
                        aria-describedby={
                          props.frameError ? frameErrorId : undefined
                        }
                        disabled={props.framePending}
                        className="min-h-11 w-full flex-wrap justify-between whitespace-normal"
                        onClick={() => changeFrame(!item.frameEnabled)}
                      >
                        <span>Moldura da Reserva</span>
                        <span
                          aria-hidden="true"
                          className="text-xs text-muted-foreground"
                        >
                          {props.framePending
                            ? "Salvando…"
                            : item.frameEnabled
                              ? "Em uso"
                              : "Padrão"}
                        </span>
                      </Button>
                      {props.frameError && (
                        <p
                          id={frameErrorId}
                          role="alert"
                          className="text-sm text-destructive"
                        >
                          Não foi possível atualizar a moldura. Tente novamente.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {(props.state === "ready" || props.state === "empty") &&
        locked.length > 0 && (
          <LockedAchievements codes={locked} progress={props.progress} />
        )}
    </section>
  );
}

import Link from "next/link";
import { ArrowRight, UserRoundCheck, UsersRound } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

import { Skeleton } from "@/components/ui/skeleton";
import type { WeeklySignups } from "@/lib/admin-weekly-signups";

export type AdminStats = {
  totalUsers: number;
  weeklySignups: WeeklySignups[];
  activeUsers: number;
  pendingUsers: number;
  disabledUsers: number;
  expiringTrials: number;
  expiredTrials: number;
  invitationsPending: number;
};

export function AdminOverview({
  stats,
  loading,
}: {
  stats: AdminStats | undefined;
  loading: boolean;
}) {
  const metrics = [
    {
      label: "Pessoas cadastradas",
      value: stats?.totalUsers,
      icon: UsersRound,
    },
    {
      label: "Contas ativas",
      value: stats?.activeUsers,
      icon: UserRoundCheck,
    },
  ];
  const attention = stats
    ? [
        {
          key: "convites-pendentes",
          anchor: "convites",
          count: stats.invitationsPending,
          singular: "convite pendente",
          plural: "convites pendentes",
        },
        {
          key: "beta-a-vencer",
          anchor: "usuarios",
          count: stats.expiringTrials,
          singular: "acesso vence nos próximos 7 dias",
          plural: "acessos vencem nos próximos 7 dias",
        },
        {
          key: "beta-vencido",
          anchor: "usuarios",
          count: stats.expiredTrials,
          singular: "acesso vencido",
          plural: "acessos vencidos",
        },
      ].filter(({ count }) => count > 0)
    : [];

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Visão geral
        </h2>
        <p className="text-sm text-muted-foreground sm:text-base">
          Convites e acessos que podem precisar da sua atenção.
        </p>
      </header>

      <section
        aria-label="Resumo de pessoas e acessos"
        aria-busy={loading && stats === undefined}
        className="grid gap-3 sm:grid-cols-2"
      >
        {metrics.map(({ label, value, icon: Icon }) => (
          <Card key={label}>
            <CardContent className="flex items-center justify-between gap-3 p-4 sm:p-5">
              <div className="space-y-1">
                <p className="text-sm font-medium text-muted-foreground">
                  {label}
                </p>
                {loading && stats === undefined ? (
                  <Skeleton aria-hidden="true" className="h-8 w-16" />
                ) : (
                  <p className="text-2xl font-semibold tabular-nums">
                    {stats === undefined ? "—" : (value ?? 0)}
                  </p>
                )}
              </div>
              <span className="rounded-xl bg-primary/10 p-2.5 text-primary">
                <Icon aria-hidden="true" className="size-5" />
              </span>
            </CardContent>
          </Card>
        ))}
      </section>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Pendências do beta</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {loading && stats === undefined ? (
            <div role="status" className="flex flex-wrap gap-2">
              <span className="sr-only">Consultando acessos…</span>
              <Skeleton aria-hidden="true" className="h-10 w-32" />
              <Skeleton aria-hidden="true" className="h-10 w-44" />
            </div>
          ) : stats === undefined ? (
            <p className="text-sm text-muted-foreground" role="status">
              Não foi possível carregar os indicadores de acesso.
            </p>
          ) : attention.length > 0 ? (
            <ul className="flex flex-col flex-wrap gap-2 sm:flex-row">
              {attention.map(({ key, anchor, count, singular, plural }) => (
                <li key={key}>
                  <Link
                    href={`/admin/usuarios?pendencia=${key}#${anchor}`}
                    className="inline-flex min-h-10 items-center gap-2 rounded-md border px-3 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {count} {count === 1 ? singular : plural}
                    <ArrowRight aria-hidden="true" className="size-4" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              Nenhuma pendência do beta agora.
            </p>
          )}
          <Link
            href="/admin/usuarios"
            className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Gerenciar pessoas e acessos
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </CardContent>
      </Card>

      <WeeklySignupsCard
        weeks={stats?.weeklySignups}
        loading={loading && stats === undefined}
      />
    </div>
  );
}

const shortWeekDate = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "UTC",
  day: "2-digit",
  month: "2-digit",
});

function WeeklySignupsCard({
  weeks,
  loading,
}: {
  weeks?: WeeklySignups[];
  loading: boolean;
}) {
  const total = weeks?.reduce((sum, week) => sum + week.count, 0) ?? 0;
  const max = Math.max(1, ...(weeks?.map((week) => week.count) ?? []));
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Novas contas por semana</CardTitle>
        <p className="text-sm text-muted-foreground">
          Últimas 8 semanas · contas ainda cadastradas
        </p>
      </CardHeader>
      <CardContent aria-busy={loading}>
        {loading ? (
          <Skeleton className="h-28 w-full" aria-hidden="true" />
        ) : !weeks?.length ? (
          <p className="text-sm text-muted-foreground">
            Histórico indisponível.
          </p>
        ) : (
          <>
            <p className="text-2xl font-semibold tabular-nums">
              {total}{" "}
              <span className="text-sm font-normal text-muted-foreground">
                no período
              </span>
            </p>
            {total === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">
                Nenhuma conta cadastrada no período.
              </p>
            ) : (
              <>
                <ul
                  aria-label="Cadastros por semana, da mais antiga à atual"
                  className="mt-4 grid grid-cols-4 gap-3 sm:grid-cols-8"
                >
                  {weeks.map(({ weekStart, count }, index) => {
                    const date = shortWeekDate.format(
                      new Date(weekStart + "T00:00:00Z"),
                    );
                    const current = index === weeks.length - 1;
                    return (
                      <li
                        key={weekStart}
                        className="grid min-w-0 grid-rows-[5.5rem_auto] items-end gap-1 text-center"
                      >
                        <span className="sr-only">
                          Semana de {date}
                          {current ? " (em andamento)" : ""}: {count}
                        </span>
                        <div
                          aria-hidden="true"
                          className="flex h-full min-w-0 flex-col justify-end border-b border-border"
                        >
                          <span className="text-xs font-medium tabular-nums">
                            {count}
                          </span>
                          <span
                            className={
                              current
                                ? "mx-auto w-3/4 max-w-12 rounded-t bg-primary"
                                : "mx-auto w-3/4 max-w-12 rounded-t bg-primary/65"
                            }
                            style={{
                              height: count
                                ? Math.max(6, (count / max) * 64)
                                : 0,
                            }}
                          />
                        </div>
                        <span
                          aria-hidden="true"
                          className="text-[0.625rem] font-medium tabular-nums text-muted-foreground sm:text-xs"
                        >
                          {date}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-3 text-xs text-muted-foreground">
                  Semana atual em andamento. O gráfico não mede uso.
                </p>
              </>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

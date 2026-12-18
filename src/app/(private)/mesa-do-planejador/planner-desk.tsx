"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  UserRoundPlus,
  Mail,
  MessageCircle,
  WalletCards,
} from "lucide-react";
import { useShellAuthenticatedUserId } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DatePickerField } from "@/components/ui/date-picker-field";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { prioritizePlannerMeetings } from "@/lib/planner-priority";
import {
  referenceStalenessDays,
  type plannerReference,
  type compareContributionTarget,
  type PlannerMeetingRecord,
  type PlannerActionItem,
  type PlannerNextAction,
} from "@/lib/planner-phase-two";
import { MeetingDraft } from "./meeting-draft";
import { PlannerAgenda } from "./planner-agenda";
import { CopyNextAction } from "./copy-next-action";
import { comparePlannerReview, plannerCurrency } from "@/lib/planner-summary";

import {
  contributionMonthLabel,
  type MonthlyContribution,
  type plannerContributionComparison,
} from "@/lib/monthly-contribution";

type Point =
  | (NonNullable<Parameters<typeof comparePlannerReview>[0]> & {
      allocation?: { label: string; valueCents: string }[];
    })
  | null;
type Contact = { email: string | null; whatsapp: string | null };
type PlannerIndicators = {
  reference?: ReturnType<typeof plannerReference>;
  monthlyTarget?: ReturnType<typeof compareContributionTarget> | null;
};
type ClientRow = PlannerIndicators & {
  id: string;
  email: string;
  acceptedAt: string | null;
  meetingDate?: string | null;
};
type Desk = { own: ClientRow[] };
type Client = Contact &
  PlannerIndicators & {
    name: string;
    current: Point;
    previous: Point;
    positionCount: number | null;
    sourceReferences: { source: string; referenceDate: string }[];
    goals: {
      name: string;
      targetAmount: string | null;
      monthlyPlannedAmount: string | null;
      progressCents: string | null;
      progressChangeCents?: string | null;
      observedOn: string | null;
    }[];
    meetingDate: string | null;
    contributionMonth?: string;
    contribution?: MonthlyContribution | null;
    contributionComparison?: ReturnType<typeof plannerContributionComparison>;
    draft: string;
    nextAction?: PlannerNextAction | null;
    meetingHistory?: PlannerMeetingRecord[];
  };
type Act = (
  action: Record<string, unknown>,
  success: string,
  revoke?: boolean,
) => Promise<unknown>;
const base = "/api/planner";
const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Não foi possível continuar.";
const dateLabel = (value: string) => value.split("-").reverse().join("/");
const decimalCurrency = (value: string) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    Number(value),
  );

function PlannerIndicators({ reference, monthlyTarget }: PlannerIndicators) {
  const remaining = monthlyTarget?.remainingCents ?? null;
  return (
    <div className="min-w-0 space-y-1 text-xs text-muted-foreground">
      <div className="flex flex-wrap items-center gap-1.5">
        {reference
          ? `${reference.source} · ${dateLabel(reference.referenceDate)}`
          : "Sem referência"}
        {reference?.stale && (
          <Badge variant="secondary">
            Dados há mais de {referenceStalenessDays} dias
          </Badge>
        )}
      </div>
      {monthlyTarget && (
        <p className="break-words">
          {contributionMonthLabel(monthlyTarget.month)} · Meta:{" "}
          {monthlyTarget.targetCents === null
            ? "Não definida"
            : plannerCurrency(monthlyTarget.targetCents)}
          {" · "}Aporte:{" "}
          {monthlyTarget.contributionCents === null
            ? "Não informado"
            : plannerCurrency(monthlyTarget.contributionCents)}
          {remaining !== null &&
            (BigInt(remaining) > 0n
              ? " · Faltam " + plannerCurrency(remaining)
              : BigInt(remaining) < 0n
                ? " · Acima da meta: " +
                  plannerCurrency((-BigInt(remaining)).toString())
                : " · Meta atingida")}
        </p>
      )}
    </div>
  );
}

async function request<T>(path = base, options?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...options,
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
  });
  const body = await response.json();
  if (!response.ok)
    throw new Error(body.message || "Não foi possível continuar.");
  return body;
}
function Field({
  name,
  label,
  children,
}: {
  name: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={name}>{label}</Label>
      {children}
    </div>
  );
}

export function PlannerDesk() {
  const viewer = useShellAuthenticatedUserId();
  const cache = useQueryClient();
  const key = ["planner", viewer];
  const [chosen, setChosen] = useState<ClientRow | null>(null);
  const [issuedCode, setIssuedCode] = useState("");
  const [inviteCopyFallback, setInviteCopyFallback] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState("");
  const desk = useQuery({
    queryKey: key,
    queryFn: () => request<Desk>(),
    staleTime: 0,
    gcTime: 0,
  });
  const client = useQuery({
    queryKey: [...key, chosen?.id],
    queryFn: ({ signal }) =>
      request<Client>(base + "?id=" + encodeURIComponent(String(chosen?.id)), {
        signal,
      }),
    enabled: chosen !== null,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchInterval: 15_000,
  });

  const act: Act = async (action, success, revoke = false) => {
    setBusy(true);
    setMessage("");
    setProblem("");
    try {
      const value = await request<{
        code?: string;
      }>(base, {
        method: revoke ? "DELETE" : "POST",
        body: JSON.stringify(action),
      });
      if (action.action === "invite" && value.code) setIssuedCode(value.code);
      if (revoke && action.id === chosen?.id) setChosen(null);
      await cache.invalidateQueries({ queryKey: key });
      setMessage(success);
      return value;
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  async function copy(value: string, success: string) {
    try {
      await navigator.clipboard.writeText(value);
      setProblem("");
      setMessage(success);
      return true;
    } catch {
      setProblem("Não foi possível copiar. Selecione o texto para copiar.");
      return false;
    }
  }

  async function copyInvitationMessage(code: string) {
    const url = new URL(
      "/privacidade-conta#compartilhamento-com-planejador",
      window.location.origin,
    );
    const invitation = [
      "Olá! Quero convidar você a compartilhar sua carteira comigo no InvestLab.",
      "Entre com o mesmo e-mail informado no convite. Depois de entrar, abra:",
      url.href,
      "",
      "Em Recebi um convite, cole o código abaixo, selecione Conferir convite e, se estiver de acordo, Aceitar e autorizar.",
      `Código: ${code}`,
      "",
      "O código vale por 7 dias. Você pode encerrar o compartilhamento quando quiser.",
    ].join("\n");
    const copied = await copy(invitation, "Mensagem do convite copiada.");
    setInviteCopyFallback(copied ? "" : invitation);
  }
  const revoke = (id: string) => act({ id }, "Acesso encerrado.", true);
  const data = desk.data;
  const pending =
    data?.own.filter((row) => row.acceptedAt === null).length ?? 0;
  const linked = (data?.own.length ?? 0) - pending;

  const rows = prioritizePlannerMeetings(data?.own ?? []);
  const hasClients = rows.length > 0;
  return (
    <section className="mx-auto min-w-0 w-full max-w-[100rem] space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight sm:text-xl">
            Carteira de clientes
          </h2>
          <p className="text-sm text-muted-foreground">
            Acompanhe carteiras, metas e próximas reuniões.
          </p>
        </div>
        {hasClients && (
          <div className="flex flex-wrap gap-2 text-sm">
            <Badge variant="outline">
              {linked} {linked === 1 ? "cliente ativo" : "clientes ativos"}
            </Badge>
            <Badge variant="secondary">
              {pending}{" "}
              {pending === 1 ? "convite pendente" : "convites pendentes"}
            </Badge>
          </div>
        )}
      </header>
      {message && (
        <p role="status" className="rounded-lg border bg-muted p-3 text-sm">
          {message}
        </p>
      )}
      {problem && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive"
        >
          {problem}
        </p>
      )}
      {desk.isPending && <p role="status">Carregando vínculos…</p>}
      {desk.isError && <p role="alert">{desk.error.message}</p>}
      {data && (
        <div
          className={
            hasClients
              ? "grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(15rem,22rem)_minmax(0,1fr)]"
              : "min-w-0"
          }
        >
          <Card
            className={
              chosen ? "hidden h-fit min-w-0 lg:block" : "h-fit min-w-0"
            }
          >
            <CardHeader>
              <CardTitle>
                <h3>
                  {hasClients
                    ? "Meus clientes"
                    : "Convide seu primeiro cliente"}
                </h3>
              </CardTitle>
              {!hasClients && (
                <div className="space-y-2">
                  <p className="max-w-md text-sm text-muted-foreground">
                    A ficha fica disponível depois que o cliente aceitar o
                    convite e autorizar a consulta.
                  </p>
                  <Link
                    href="/demonstracao#mesa-do-planejador"
                    className="inline-flex min-h-10 items-center rounded-md text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Ver ficha de exemplo
                  </Link>
                </div>
              )}
            </CardHeader>
            <CardContent className="space-y-3">
              {rows.map(({ row, priority }) => (
                <div
                  key={row.id}
                  className="min-w-0 space-y-2 rounded-xl border p-3"
                >
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                    <p className="min-w-0 break-all text-sm font-medium">
                      {row.email}
                    </p>
                    <Badge variant={row.acceptedAt ? "default" : "secondary"}>
                      {row.acceptedAt ? "Autorizado" : "Aguardando aceite"}
                    </Badge>
                  </div>
                  {row.acceptedAt && (
                    <PlannerIndicators
                      reference={row.reference}
                      monthlyTarget={row.monthlyTarget}
                    />
                  )}
                  {priority && (
                    <p className="text-sm font-medium">
                      {priority.daysUntil === 0
                        ? "Reunião hoje"
                        : `Reunião próxima · ${dateLabel(priority.date)}`}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {row.acceptedAt && (
                      <Button
                        size="sm"
                        variant={chosen?.id === row.id ? "default" : "outline"}
                        onClick={() => {
                          setChosen(row);
                          document
                            .getElementById("planner-ficha")
                            ?.scrollIntoView({ block: "nearest" });
                        }}
                      >
                        Abrir ficha
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => void revoke(row.id)}
                    >
                      {row.acceptedAt ? "Encerrar acesso" : "Cancelar convite"}
                    </Button>
                  </div>
                </div>
              ))}
              <form
                className={
                  hasClients ? "space-y-2 border-t pt-4" : "max-w-md space-y-2"
                }
                onSubmit={(event: FormEvent<HTMLFormElement>) => {
                  event.preventDefault();
                  setIssuedCode("");
                  setInviteCopyFallback("");
                  const email = new FormData(event.currentTarget).get("email");
                  void act(
                    { action: "invite", email },
                    "Convite criado. Copie a mensagem e envie por um canal de confiança.",
                  );
                }}
              >
                <Field name="invite-email" label="E-mail do cliente">
                  <Input
                    name="email"
                    id="invite-email"
                    type="email"
                    maxLength={254}
                    required
                    placeholder="cliente@exemplo.com"
                  />
                </Field>
                <Button
                  type="submit"
                  disabled={busy}
                  className="min-h-11 w-full sm:w-auto"
                >
                  <UserRoundPlus aria-hidden="true" /> Criar convite
                </Button>
              </form>
              {issuedCode && (
                <div className="space-y-2 rounded-xl border bg-muted/50 p-3">
                  <Field
                    name="issued-code"
                    label="Código do convite (válido por 7 dias)"
                  >
                    <Input id="issued-code" value={issuedCode} readOnly />
                  </Field>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      className="min-h-11"
                      onClick={() => void copyInvitationMessage(issuedCode)}
                    >
                      Copiar mensagem
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-11"
                      onClick={() => void copy(issuedCode, "Código copiado.")}
                    >
                      Copiar código
                    </Button>
                  </div>
                  {inviteCopyFallback && (
                    <Field
                      name="invite-copy-fallback"
                      label="Mensagem do convite"
                    >
                      <Textarea
                        id="invite-copy-fallback"
                        rows={6}
                        value={inviteCopyFallback}
                        readOnly
                      />
                    </Field>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
          {hasClients && (
            <div
              id="planner-ficha"
              className={
                chosen ? "min-w-0 scroll-mt-24" : "hidden min-w-0 lg:block"
              }
            >
              {chosen ? (
                <Button
                  variant="ghost"
                  className="mb-3 min-h-11 lg:hidden"
                  onClick={() => setChosen(null)}
                >
                  <ArrowLeft aria-hidden="true" /> Voltar aos clientes
                </Button>
              ) : (
                <Card className="border-dashed">
                  <CardContent className="flex min-h-44 flex-col items-start justify-center gap-2 p-6">
                    <WalletCards
                      className="size-6 text-primary"
                      aria-hidden="true"
                    />
                    <h3 className="font-semibold">
                      {linked
                        ? "Selecione um cliente"
                        : "Aguardando confirmação"}
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      {linked
                        ? "Abra uma ficha para acompanhar a carteira e preparar a reunião."
                        : "A ficha aparece aqui depois que o cliente autorizar a consulta."}
                    </p>
                  </CardContent>
                </Card>
              )}
              {chosen && client.isPending && (
                <p role="status">Carregando ficha…</p>
              )}
              {chosen && client.isError && (
                <p role="alert">{client.error.message}</p>
              )}
              {chosen && !client.isError && client.data && (
                <ClientPanel
                  key={chosen.id}
                  row={client.data}
                  id={chosen.id}
                  busy={busy}
                  act={act}
                  copy={async (value, success) => {
                    await copy(value, success);
                  }}
                />
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function ClientPanel({
  row,
  id,
  busy,
  act,
  copy,
}: {
  row: Client;
  id: string;
  busy: boolean;
  act: Act;
  copy: (value: string, success: string) => Promise<void>;
}) {
  const [meetingDate, setMeetingDate] = useState(row.meetingDate ?? "");
  const change = comparePlannerReview(row.current, row.previous);
  const reviewChecks = [
    !row.current
      ? "Posição ainda não disponível."
      : !row.current.complete || row.current.knownValueCents === null
        ? "A posição atual não tem um saldo completo."
        : null,
    !row.previous
      ? "Sem uma revisão anterior para comparar."
      : change === null
        ? "Não há dados comparáveis entre as duas revisões."
        : null,
    row.current && row.sourceReferences.length === 0
      ? "A fonte da posição atual não foi informada."
      : null,
    row.contributionMonth && !row.contribution
      ? "O aporte do mês ainda não foi informado."
      : null,
  ].filter((check): check is string => check !== null);
  const observed = row.current?.allocation ?? [];
  const previous = row.previous?.allocation ?? [];
  const allocationLabels = [
    ...new Set([...observed, ...previous].map(({ label }) => label)),
  ];
  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-col items-start justify-between gap-3 sm:flex-row">
        <div className="min-w-0 space-y-1">
          <Badge variant="outline">Ficha do cliente</Badge>
          <CardTitle>
            <h2 className="break-words text-xl">{row.name}</h2>
          </CardTitle>
        </div>
        <div className="flex flex-wrap gap-2">
          {row.whatsapp && (
            <Button asChild size="sm" variant="outline">
              <a
                href={"https://wa.me/" + row.whatsapp}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircle aria-hidden="true" /> WhatsApp
              </a>
            </Button>
          )}
          {row.email && (
            <Button asChild size="sm" variant="outline">
              <a href={"mailto:" + encodeURIComponent(row.email)}>
                <Mail aria-hidden="true" /> E-mail
              </a>
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        <PlannerAgenda hasContributionMonth={Boolean(row.contributionMonth)} />
        <section aria-labelledby="planner-review-heading" className="space-y-3">
          <h3 id="planner-review-heading" className="font-semibold">
            O que mudou
          </h3>
          <div
            id="planner-agenda-review"
            role="group"
            aria-labelledby="planner-agenda-review-label"
            tabIndex={-1}
            className="grid min-w-0 scroll-mt-24 gap-3 sm:grid-cols-2"
          >
            <div className="min-w-0 rounded-xl border bg-muted/35 p-4">
              <p className="text-sm text-muted-foreground">
                {row.current
                  ? row.current.complete
                    ? "Saldo observado"
                    : "Saldo parcial"
                  : "Saldo"}
              </p>
              <p className="break-words text-xl font-semibold tabular-nums">
                {plannerCurrency(row.current?.knownValueCents ?? null)}
              </p>
              <p className="text-xs text-muted-foreground">
                {row.current
                  ? dateLabel(row.current.referenceDate)
                  : "Sem posição cadastrada"}
              </p>
            </div>
            <div className="min-w-0 rounded-xl border p-4">
              <p
                id="planner-agenda-review-label"
                className="text-sm text-muted-foreground"
              >
                Desde a última revisão
              </p>
              <p className="break-words text-xl font-semibold tabular-nums">
                {plannerCurrency(change)}
              </p>
              <p className="text-xs text-muted-foreground">
                {row.previous
                  ? "Base: " + dateLabel(row.previous.referenceDate)
                  : "Sem revisão anterior"}
              </p>
            </div>
          </div>
        </section>
        {reviewChecks.length > 0 && (
          <section
            aria-labelledby="planner-review-checks"
            className="min-w-0 space-y-2 rounded-xl border bg-muted/30 p-4"
          >
            <h3 id="planner-review-checks" className="font-semibold">
              O que falta conferir
            </h3>
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              {reviewChecks.map((check) => (
                <li key={check}>{check}</li>
              ))}
            </ul>
          </section>
        )}
        <PlannerIndicators
          reference={row.reference}
          monthlyTarget={row.monthlyTarget}
        />
        {row.contributionMonth && (
          <section
            id="planner-agenda-contribution"
            tabIndex={-1}
            aria-label="Aportes informados"
            className="scroll-mt-24 space-y-1 border-y py-2 text-sm"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <span>
                Aporte de {contributionMonthLabel(row.contributionMonth)}
              </span>
              <span className="text-muted-foreground">
                {row.contribution
                  ? plannerCurrency(row.contribution.amountCents) +
                    " · informado pelo cliente"
                  : "Não informado"}
              </span>
            </div>
            {row.contributionComparison && (
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span>
                  Na revisão:{" "}
                  {contributionMonthLabel(row.contributionComparison.month)}
                </span>
                <span>
                  {row.contributionComparison.previous
                    ? plannerCurrency(
                        row.contributionComparison.previous.amountCents,
                      )
                    : row.contributionComparison.wasCaptured
                      ? "Não informado na época"
                      : "Sem registro na revisão salva"}
                  {row.contributionComparison.changeCents !== null &&
                    " · Diferença: " +
                      plannerCurrency(row.contributionComparison.changeCents)}
                </span>
              </div>
            )}
          </section>
        )}
        <section aria-label="Alocação observada" className="space-y-2">
          <h3 className="font-semibold">Alocação observada</h3>
          {allocationLabels.length > 0 ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {allocationLabels.map((label) => {
                const current = observed.find((entry) => entry.label === label);
                const prior = previous.find((entry) => entry.label === label);
                return (
                  <div key={label} className="rounded-lg border px-3 py-2">
                    <p className="text-sm text-muted-foreground">{label}</p>
                    <p className="font-semibold tabular-nums">
                      {current
                        ? plannerCurrency(current.valueCents)
                        : "Não observado neste período"}
                    </p>
                    {prior && (
                      <p className="text-xs text-muted-foreground">
                        Na revisão anterior: {plannerCurrency(prior.valueCents)}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Sem alocação disponível para este período.
            </p>
          )}
        </section>
        {row.sourceReferences.length > 0 && (
          <p className="break-words text-xs text-muted-foreground">
            Fontes:{" "}
            {row.sourceReferences
              .map(
                (item) =>
                  item.source + " (" + dateLabel(item.referenceDate) + ")",
              )
              .join(" · ")}
          </p>
        )}
        {change !== null && (
          <p className="text-xs text-muted-foreground">
            A variação observada não separa aportes de rendimentos.
          </p>
        )}
        <section aria-label="Metas do cliente" className="space-y-2">
          <h3 className="font-semibold">Metas do cliente</h3>
          {row.goals.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Aportes planejados não são aportes confirmados. A ficha só compara
              saldos de metas com observações em datas diferentes.
            </p>
          )}
          {row.goals.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhuma meta cadastrada.
            </p>
          ) : (
            <ul className="space-y-2">
              {row.goals.map((goal, index) => (
                <li
                  className="break-words rounded-xl border p-3 text-sm"
                  key={index}
                >
                  <strong>{goal.name}</strong>
                  <div className="text-muted-foreground">
                    {goal.targetAmount &&
                      "Meta: " + decimalCurrency(goal.targetAmount)}
                    {goal.monthlyPlannedAmount &&
                      " · Aporte planejado: " +
                        decimalCurrency(goal.monthlyPlannedAmount) +
                        "/mês"}
                    {goal.progressCents !== null &&
                      " · Saldo observado: " +
                        plannerCurrency(goal.progressCents) +
                        (goal.observedOn
                          ? " em " + dateLabel(goal.observedOn)
                          : "")}
                  </div>
                  {goal.progressChangeCents != null && (
                    <div className="mt-1 font-medium">
                      Variação do saldo desde a revisão:{" "}
                      {plannerCurrency(goal.progressChangeCents)}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
        <form
          className="flex flex-wrap items-end gap-2 rounded-xl border p-3"
          onSubmit={(event) => {
            event.preventDefault();
            void act(
              { action: "meeting", id, date: meetingDate || null },
              "Data atualizada.",
            );
          }}
        >
          <DatePickerField
            id="meeting"
            label="Próxima reunião"
            value={meetingDate}
            onChange={setMeetingDate}
          />
          <Button size="sm" variant="outline" disabled={busy}>
            Salvar data
          </Button>
        </form>
        <MeetingDraft
          template={row.draft}
          copy={copy}
          busy={busy}
          save={(summary) =>
            act(
              { action: "archive-meeting-summary", id, summary },
              "Resumo guardado no histórico.",
            )
          }
        >
          <Button
            variant="outline"
            disabled={!row.current || busy}
            onClick={() =>
              void act({ action: "review", id }, "Revisão registrada.")
            }
          >
            Registrar revisão
          </Button>
        </MeetingDraft>
        <PlannerFollowUp
          next={row.nextAction ?? null}
          history={row.meetingHistory ?? []}
          busy={busy}
          onSave={({ revision, additional, responsible, ...primary }) =>
            act(
              {
                action: "save-next-actions",
                id,
                expectedRevision: revision ?? null,
                next: {
                  ...primary,
                  responsible: responsible ?? null,
                  additional: (additional ?? []).map((item) => ({
                    ...item,
                    responsible: item.responsible ?? null,
                  })),
                },
              },
              "Próximos passos salvos.",
            )
          }
        />
      </CardContent>
    </Card>
  );
}

const roleLabels = {
  planner: "Planejador",
  client: "Cliente",
  both: "Ambos",
} as const;

function ActionResponsible({
  label,
  value,
  onChange,
}: {
  label: string;
  value: PlannerActionItem["responsible"];
  onChange: (value: PlannerActionItem["responsible"]) => void;
}) {
  return (
    <label className="grid min-w-0 gap-1 text-sm font-medium">
      {label}
      <select
        className="min-h-11 min-w-0 rounded-md border bg-background px-3"
        value={value ?? ""}
        onChange={(event) => {
          const selected = event.currentTarget.value;
          if (
            selected === "planner" ||
            selected === "client" ||
            selected === "both"
          )
            onChange(selected);
          else onChange(null);
        }}
      >
        <option value="">Não definido</option>
        {Object.entries(roleLabels).map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function PlannerFollowUp({
  next,
  history,
  busy,
  onSave,
}: {
  next: PlannerNextAction | null;
  history: PlannerMeetingRecord[];
  busy: boolean;
  onSave: (next: PlannerNextAction) => Promise<unknown>;
}) {
  const [editing, setEditing] = useState(false);
  const editRevision = useRef(0);
  const editSession = useRef(0);
  const [text, setText] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [responsible, setResponsible] =
    useState<PlannerActionItem["responsible"]>();
  const [additional, setAdditional] = useState<PlannerActionItem[]>([]);
  const [baseRevision, setBaseRevision] = useState<string>();
  const actionsComplete =
    text.trim() && additional.every((item) => item.text.trim());
  const updateAdditional = (
    index: number,
    change: Partial<PlannerActionItem>,
  ) => {
    editRevision.current++;
    setAdditional((actions) =>
      actions.map((item, position) =>
        position === index ? { ...item, ...change } : item,
      ),
    );
  };
  return (
    <section
      id="planner-agenda-follow-up"
      tabIndex={-1}
      aria-label="Acompanhamento da reunião"
      className="min-w-0 scroll-mt-24 space-y-3"
    >
      <section
        aria-label="Próximo passo"
        className="space-y-2 rounded-xl border p-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Próximo passo</h3>
          {!editing && (
            <Button
              size="sm"
              type="button"
              variant="outline"
              onClick={() => {
                editRevision.current++;
                editSession.current++;
                setText(next?.text ?? "");
                setDueDate(next?.dueDate ?? "");
                setResponsible(next?.responsible);
                setAdditional(next?.additional ?? []);
                setBaseRevision(next?.revision);
                setEditing(true);
              }}
            >
              {next ? "Editar próximo passo" : "Registrar próximo passo"}
            </Button>
          )}
        </div>
        {editing ? (
          <form
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!actionsComplete) return;
              const submittedRevision = ++editRevision.current;
              const submittedSession = editSession.current;
              void onSave({
                text: text.trim(),
                dueDate: dueDate || null,
                completed: next?.completed ?? false,
                ...(responsible !== undefined ? { responsible } : {}),
                ...(additional.length || next?.additional?.length
                  ? {
                      additional: additional
                        .filter((item) => item.text.trim())
                        .map((item) => ({ ...item, text: item.text.trim() })),
                    }
                  : {}),
                ...(baseRevision ? { revision: baseRevision } : {}),
              }).then((result) => {
                if (!result || editSession.current !== submittedSession) return;
                if (editRevision.current === submittedRevision) {
                  setEditing(false);
                } else if (
                  typeof result === "object" &&
                  "revision" in result &&
                  typeof result.revision === "string"
                ) {
                  setBaseRevision(result.revision);
                }
              });
            }}
          >
            <Field name="next-action-text" label="Ação combinada">
              <Input
                id="next-action-text"
                value={text}
                required
                maxLength={280}
                onChange={(event) => {
                  editRevision.current++;
                  setText(event.currentTarget.value);
                }}
              />
            </Field>
            <DatePickerField
              id="next-action-due"
              label="Prazo (opcional)"
              value={dueDate}
              onChange={(value) => {
                editRevision.current++;
                setDueDate(value);
              }}
            />
            <ActionResponsible
              label="Responsável (opcional)"
              value={responsible}
              onChange={(value) => {
                editRevision.current++;
                setResponsible(value);
              }}
            />
            {additional.map((item, index) => (
              <fieldset
                className="min-w-0 space-y-2 rounded-xl border p-3"
                key={index}
              >
                <legend className="px-1 text-sm font-semibold">
                  Ação {index + 2}
                </legend>
                <Field
                  name={`next-action-${index + 2}`}
                  label={`Ação combinada ${index + 2}`}
                >
                  <Input
                    id={`next-action-${index + 2}`}
                    value={item.text}
                    maxLength={280}
                    required
                    onChange={(event) =>
                      updateAdditional(index, {
                        text: event.currentTarget.value,
                      })
                    }
                  />
                </Field>
                <DatePickerField
                  id={`next-action-due-${index + 2}`}
                  label={`Prazo da ação ${index + 2} (opcional)`}
                  value={item.dueDate ?? ""}
                  onChange={(value) =>
                    updateAdditional(index, { dueDate: value || null })
                  }
                />
                <ActionResponsible
                  label={`Responsável pela ação ${index + 2} (opcional)`}
                  value={item.responsible}
                  onChange={(value) =>
                    updateAdditional(index, { responsible: value })
                  }
                />
                <Button
                  variant="ghost"
                  type="button"
                  size="sm"
                  onClick={() => {
                    editRevision.current++;
                    setAdditional((actions) =>
                      actions.filter((_, position) => position !== index),
                    );
                  }}
                >
                  Remover ação {index + 2}
                </Button>
              </fieldset>
            ))}
            {additional.length < 2 && (
              <Button
                variant="outline"
                type="button"
                size="sm"
                onClick={() => {
                  editRevision.current++;
                  setAdditional((actions) => [
                    ...actions,
                    { text: "", dueDate: null, completed: false },
                  ]);
                }}
              >
                Adicionar outra ação
              </Button>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                type="submit"
                disabled={busy || !actionsComplete}
              >
                {additional.length
                  ? "Salvar próximos passos"
                  : "Salvar próximo passo"}
              </Button>
              <Button
                size="sm"
                type="button"
                variant="ghost"
                onClick={() => {
                  editRevision.current++;
                  editSession.current++;
                  setEditing(false);
                }}
              >
                Cancelar edição
              </Button>
            </div>
          </form>
        ) : next ? (
          <>
            <p className="break-words text-sm">{next.text}</p>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">
                {next.completed ? "Concluído" : "Pendente"}
              </Badge>
              {next.responsible && (
                <span className="text-xs text-muted-foreground">
                  Responsável: {roleLabels[next.responsible]}
                </span>
              )}
              {next.dueDate && (
                <span className="text-xs text-muted-foreground">
                  Prazo: {dateLabel(next.dueDate)}
                </span>
              )}
              <Button
                size="sm"
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() =>
                  void onSave({ ...next, completed: !next.completed })
                }
              >
                {next.completed ? "Reabrir ação" : "Concluir ação"}
              </Button>
            </div>
            {next.additional?.map((item, index) => (
              <div key={index} className="space-y-2 rounded-lg border p-3">
                <p className="break-words text-sm">{item.text}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">
                    {item.completed ? "Concluída" : "Pendente"}
                  </Badge>
                  {item.responsible && (
                    <span className="text-xs">
                      Responsável: {roleLabels[item.responsible]}
                    </span>
                  )}
                  {item.dueDate && (
                    <span className="text-xs">
                      Prazo: {dateLabel(item.dueDate)}
                    </span>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void onSave({
                        ...next,
                        additional: next.additional?.map((value, position) =>
                          position === index
                            ? { ...value, completed: !value.completed }
                            : value,
                        ),
                      })
                    }
                  >
                    {item.completed ? "Reabrir" : "Concluir"} ação {index + 2}
                  </Button>
                </div>
              </div>
            ))}
            <CopyNextAction
              key={JSON.stringify([next.text, next.dueDate])}
              text={next.text}
              dueDate={next.dueDate}
            />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            Nenhuma ação registrada.
          </p>
        )}
      </section>
      <section aria-label="Histórico de reuniões" className="space-y-2">
        <h3 className="font-semibold">Histórico de reuniões</h3>
        <p className="text-sm text-muted-foreground">
          Os resumos guardados ficam nesta ficha, só para o planejador.
        </p>
        {history.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhum resumo guardado.
          </p>
        ) : (
          history.map((record) => (
            <details className="rounded-xl border px-3 py-2" key={record.id}>
              <summary className="cursor-pointer font-medium">
                Resumo guardado em{" "}
                {new Intl.DateTimeFormat("pt-BR", {
                  timeZone: "America/Sao_Paulo",
                  dateStyle: "short",
                  timeStyle: "short",
                }).format(new Date(record.savedAt))}
              </summary>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm">
                {record.summary}
              </p>
              {record.nextAction && (
                <p className="mt-2 break-words text-sm text-muted-foreground">
                  Próximo passo: {record.nextAction.text}
                  {record.nextAction.dueDate
                    ? " · Prazo: " + dateLabel(record.nextAction.dueDate)
                    : ""}{" "}
                  · {record.nextAction.completed ? "Concluído" : "Pendente"}
                  {record.nextAction.responsible &&
                    " · Responsável: " +
                      roleLabels[record.nextAction.responsible]}
                </p>
              )}
              {record.nextAction?.additional?.map((item, index) => (
                <p
                  className="mt-2 break-words text-sm text-muted-foreground"
                  key={index}
                >
                  Ação {index + 2}: {item.text}
                  {item.dueDate && " · Prazo: " + dateLabel(item.dueDate)}
                  {item.responsible &&
                    " · Responsável: " + roleLabels[item.responsible]}
                  {" · "}
                  {item.completed ? "Concluída" : "Pendente"}
                </p>
              ))}
            </details>
          ))
        )}
      </section>
    </section>
  );
}

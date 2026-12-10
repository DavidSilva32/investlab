"use client";

import { useState, type FormEvent, type ReactNode } from "react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { prioritizePlannerMeetings } from "@/lib/planner-priority";
import { MeetingDraft } from "./meeting-draft";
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
type ClientRow = {
  id: string;
  email: string;
  acceptedAt: string | null;
  meetingDate?: string | null;
};
type Desk = { own: ClientRow[] };
type Client = Contact & {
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
    } catch {
      setProblem("Não foi possível copiar. Selecione o texto para copiar.");
    }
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
                <p className="max-w-md text-sm text-muted-foreground">
                  A ficha fica disponível depois que o cliente aceitar o convite
                  e autorizar a consulta.
                </p>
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
                  const email = new FormData(event.currentTarget).get("email");
                  void act(
                    { action: "invite", email },
                    "Convite criado. Copie o código e envie por um canal de confiança.",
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
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void copy(issuedCode, "Código copiado.")}
                  >
                    Copiar código
                  </Button>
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
                  copy={copy}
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
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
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
            <p className="text-sm text-muted-foreground">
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
        {row.contributionMonth && (
          <section
            aria-label="Aportes informados"
            className="space-y-1 border-y py-2 text-sm"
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
        <MeetingDraft template={row.draft} copy={copy}>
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
      </CardContent>
    </Card>
  );
}

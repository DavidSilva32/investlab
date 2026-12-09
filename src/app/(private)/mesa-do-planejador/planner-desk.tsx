"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ClipboardList,
  Mail,
  MessageCircle,
  ShieldCheck,
  UsersRound,
  WalletCards,
} from "lucide-react";
import { useShellAuthenticatedUserId } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DatePickerField } from "@/components/ui/date-picker-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { comparePlannerReview, plannerCurrency } from "@/lib/planner-summary";

type Point = Parameters<typeof comparePlannerReview>[0];
type Contact = { email: string | null; whatsapp: string | null };
type ClientRow = { id: string; email: string; acceptedAt: string | null };
type Desk = {
  own: ClientRow[];
  sharedWith: { id: string; name: string }[];
  contact: Contact;
};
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
    observedOn: string | null;
  }[];
  meetingDate: string | null;
  draft: string;
};
type Invite = { plannerName: string; plannerEmail: string };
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
  const [tab, setTab] = useState<"clients" | "privacy">("clients");
  const [issuedCode, setIssuedCode] = useState("");
  const [code, setCode] = useState("");
  const [invite, setInvite] = useState<Invite | null>(null);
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
        plannerName?: string;
        plannerEmail?: string;
      }>(base, {
        method: revoke ? "DELETE" : "POST",
        body: JSON.stringify(action),
      });
      if (action.action === "invite" && value.code) setIssuedCode(value.code);
      if (
        action.action === "preview" &&
        value.plannerName &&
        value.plannerEmail
      )
        setInvite({
          plannerName: value.plannerName,
          plannerEmail: value.plannerEmail,
        });
      if (action.action === "accept") {
        setCode("");
        setInvite(null);
      }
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

  return (
    <section className="mx-auto min-w-0 w-full max-w-6xl space-y-5">
      <header className="overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/10 via-card to-card p-5 sm:p-8">
        <Badge
          variant="outline"
          className="mb-3 gap-1 border-primary/25 bg-card text-primary"
        >
          <ClipboardList className="size-3.5" aria-hidden="true" />{" "}
          Acompanhamento financeiro
        </Badge>
        <h2 className="max-w-2xl text-2xl font-semibold tracking-tight sm:text-3xl">
          Prepare a próxima conversa com seu cliente
        </h2>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
          Veja como a carteira e as metas evoluíram. Depois, prepare um resumo
          para revisar e compartilhar quando quiser.
        </p>
        {data && (
          <div className="mt-5 flex flex-wrap gap-2 text-sm">
            <span className="rounded-full border bg-card px-3 py-1">
              <strong>{linked}</strong>{" "}
              {linked === 1 ? "cliente ativo" : "clientes ativos"}
            </span>
            <span className="rounded-full border bg-card px-3 py-1">
              <strong>{pending}</strong>{" "}
              {pending === 1 ? "convite pendente" : "convites pendentes"}
            </span>
          </div>
        )}
      </header>
      <div
        className="flex flex-wrap gap-2 rounded-xl bg-muted p-1"
        role="group"
        aria-label="Área de trabalho"
      >
        <Button
          variant={tab === "clients" ? "default" : "ghost"}
          onClick={() => setTab("clients")}
          aria-pressed={tab === "clients"}
        >
          <UsersRound aria-hidden="true" /> Meus clientes
        </Button>
        <Button
          variant={tab === "privacy" ? "default" : "ghost"}
          onClick={() => setTab("privacy")}
          aria-pressed={tab === "privacy"}
        >
          <ShieldCheck aria-hidden="true" /> Meu acesso
        </Button>
      </div>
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
      {tab === "clients" ? (
        <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
          <Card className="h-fit min-w-0">
            <CardHeader>
              <CardTitle>
                <h2>Carteira de clientes</h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {data?.own.length === 0 && (
                <p className="rounded-xl bg-muted p-3 text-sm text-muted-foreground">
                  Nenhum cliente ainda. Envie um convite para começar.
                </p>
              )}
              {data?.own.map((row) => (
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
                className="space-y-2 border-t pt-4"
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
                  className="w-full sm:w-auto"
                >
                  Criar convite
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
          <div id="planner-ficha" className="min-w-0 scroll-mt-24">
            {!chosen && (
              <Card className="border-dashed">
                <CardContent className="flex min-h-48 flex-col items-start justify-center gap-3 p-6 sm:p-8">
                  <WalletCards
                    className="size-7 text-primary"
                    aria-hidden="true"
                  />
                  <h2 className="text-lg font-semibold">
                    A ficha do cliente aparece aqui
                  </h2>
                  <p className="max-w-sm text-sm text-muted-foreground">
                    Depois do aceite, abra a ficha para ver o saldo observado,
                    as metas e o ponto de partida da próxima reunião.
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
        </div>
      ) : (
        <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle>
                <h2>Quem pode me acompanhar</h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Sua carteira só é compartilhada depois que você confirmar. Você
                pode retirar o acesso a qualquer momento.
              </p>
              {data?.sharedWith.length === 0 && (
                <p className="rounded-xl bg-muted p-3 text-sm text-muted-foreground">
                  Nenhum planejador tem acesso agora.
                </p>
              )}
              {data?.sharedWith.map((row) => (
                <div
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"
                >
                  <span className="min-w-0 break-words">{row.name}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void revoke(row.id)}
                  >
                    Revogar acesso
                  </Button>
                </div>
              ))}
              <form
                className="space-y-3 border-t pt-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  void act(
                    invite
                      ? { action: "accept", code: code.trim(), consent: true }
                      : { action: "preview", code: code.trim() },
                    invite
                      ? "Acesso autorizado."
                      : "Confira quem pediu acesso.",
                  );
                }}
              >
                <Field name="consent-code" label="Código recebido">
                  <Input
                    id="consent-code"
                    value={code}
                    onChange={(event) => {
                      setCode(event.target.value);
                      setInvite(null);
                    }}
                    minLength={32}
                    maxLength={32}
                    required
                  />
                </Field>
                {invite && (
                  <div className="space-y-3 rounded-xl border border-primary/25 bg-primary/5 p-4">
                    <div>
                      <p className="text-sm font-semibold">
                        Solicitado por {invite.plannerName}
                      </p>
                      <p className="break-all text-sm text-muted-foreground">
                        {invite.plannerEmail}
                      </p>
                    </div>
                    <label className="flex items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        required
                        className="mt-1 size-4 shrink-0 accent-primary"
                      />
                      Autorizo acesso somente para consulta da minha carteira,
                      metas e dos contatos que escolhi compartilhar.
                    </label>
                  </div>
                )}
                <Button
                  type="submit"
                  disabled={busy}
                  variant={invite ? "default" : "outline"}
                >
                  {invite ? "Aceitar e autorizar" : "Conferir convite"}
                </Button>
              </form>
            </CardContent>
          </Card>
          {data && (
            <Card className="min-w-0">
              <CardHeader>
                <CardTitle>
                  <h2>Meus contatos de atendimento</h2>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form
                  className="space-y-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const form = new FormData(event.currentTarget);
                    void act(
                      {
                        action: "contact",
                        email: String(form.get("email")).trim() || null,
                        whatsapp:
                          String(form.get("phone")).replace(/[^0-9]/g, "") ||
                          null,
                      },
                      "Contatos atualizados.",
                    );
                  }}
                >
                  <p className="text-sm text-muted-foreground">
                    Preenchimento opcional. Só planejadores autorizados veem
                    esses contatos.
                  </p>
                  <Field name="contact-email" label="E-mail">
                    <Input
                      id="contact-email"
                      name="email"
                      type="email"
                      maxLength={254}
                      defaultValue={data.contact.email ?? ""}
                    />
                  </Field>
                  <Field name="contact-phone" label="WhatsApp com DDI">
                    <Input
                      id="contact-phone"
                      name="phone"
                      type="tel"
                      maxLength={22}
                      placeholder="+55 21 99999-9999"
                      defaultValue={data.contact.whatsapp ?? ""}
                    />
                  </Field>
                  <Button type="submit" disabled={busy} variant="outline">
                    Salvar contatos
                  </Button>
                </form>
              </CardContent>
            </Card>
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
  const [draft, setDraft] = useState<string | null>(null);
  const [meetingDate, setMeetingDate] = useState(row.meetingDate ?? "");
  const change = comparePlannerReview(row.current, row.previous);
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
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setDraft(row.draft)}>Gerar resumo</Button>
          <Button
            variant="outline"
            disabled={!row.current || busy}
            onClick={() =>
              void act({ action: "review", id }, "Revisão registrada.")
            }
          >
            Registrar revisão
          </Button>
        </div>
        {draft !== null && (
          <div className="space-y-2 rounded-xl border bg-muted/30 p-3">
            <Field name="meeting-draft" label="Resumo para revisar">
              <Textarea
                id="meeting-draft"
                rows={7}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
              />
            </Field>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void copy(draft, "Resumo copiado.")}
            >
              Copiar resumo
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

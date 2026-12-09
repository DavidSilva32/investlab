"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Consent = {
  sharedWith: { id: string; name: string }[];
  contact: { email: string | null; whatsapp: string | null };
};
type Invitation = { plannerName: string; plannerEmail: string };
const endpoint = "/api/planner-consent";
const failure = "Não foi possível continuar. Tente novamente.";
async function request<T>(options?: RequestInit): Promise<T> {
  const response = await fetch(endpoint, {
    ...options,
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
  });
  if (!response.ok) {
    const body = await response.json();
    throw new Error(body.message || failure);
  }
  return response.json();
}

export function PlannerConsent({ ownerId }: { ownerId: string }) {
  const cache = useQueryClient();
  const key = ["planner-consent", ownerId];
  const state = useQuery({
    queryKey: key,
    queryFn: () => request<Consent>(),
    staleTime: 0,
    gcTime: 0,
  });
  const [code, setCode] = useState("");
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [problem, setProblem] = useState("");
  async function action(
    body: Record<string, unknown>,
    message: string,
    method = "POST",
  ) {
    setStatus("");
    setProblem("");
    setBusy(true);
    try {
      const result = await request<Invitation>({
        method,
        body: JSON.stringify(body),
      });
      if (body.action === "preview") setInvitation(result);
      if (body.action === "accept") {
        setCode("");
        setInvitation(null);
      }
      await cache.invalidateQueries({ queryKey: key });
      setStatus(message);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : failure);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card
      id="compartilhamento-com-planejador"
      className="scroll-mt-4 lg:col-span-2"
    >
      <CardHeader>
        <CardTitle>
          <h2 className="flex items-center gap-2">
            <ShieldCheck className="size-5 text-primary" aria-hidden="true" />{" "}
            Compartilhamento com planejador
          </h2>
        </CardTitle>
        <CardDescription>
          Só quem você autorizar pode consultar sua carteira e suas metas. Você
          pode retirar esse acesso a qualquer momento.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {state.isPending && (
          <p role="status" className="text-sm">
            Carregando acesso autorizado…
          </p>
        )}
        {state.isError && (
          <p role="alert" className="text-sm text-destructive">
            {state.error.message}
          </p>
        )}
        {status && (
          <p role="status" className="rounded-lg bg-muted p-3 text-sm">
            {status}
          </p>
        )}
        {problem && (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
        {state.data?.sharedWith.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Nenhum planejador tem acesso agora.
          </p>
        )}
        {state.data?.sharedWith.map((item) => (
          <div
            key={item.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
          >
            <p className="min-w-0 break-words text-sm font-medium">
              {item.name}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() =>
                void action({ id: item.id }, "Acesso revogado.", "DELETE")
              }
            >
              Revogar acesso
            </Button>
          </div>
        ))}
        <div className="grid items-start gap-5 md:grid-cols-2">
          <form
            className="space-y-3 rounded-lg border p-4"
            onSubmit={(event) => {
              event.preventDefault();
              void action(
                invitation
                  ? { action: "accept", code: code.trim(), consent: true }
                  : { action: "preview", code: code.trim() },
                invitation
                  ? "Acesso autorizado."
                  : "Confira quem pediu acesso.",
              );
            }}
          >
            <h3 className="font-medium">Recebi um convite</h3>
            <div className="space-y-1.5">
              <Label htmlFor="planner-consent-code">Código recebido</Label>
              <Input
                id="planner-consent-code"
                value={code}
                minLength={32}
                maxLength={32}
                required
                onChange={(event) => {
                  setCode(event.target.value);
                  setInvitation(null);
                }}
              />
            </div>
            {invitation && (
              <div className="space-y-3 rounded-lg border bg-primary/5 p-3 text-sm">
                <p>
                  <strong>Solicitado por {invitation.plannerName}</strong>
                  <br />
                  <span className="break-all text-muted-foreground">
                    {invitation.plannerEmail}
                  </span>
                </p>
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    required
                    className="mt-1 size-4 shrink-0 accent-primary"
                  />{" "}
                  Autorizo somente a consulta da minha carteira, das minhas
                  metas e dos contatos que eu escolher compartilhar.
                </label>
              </div>
            )}
            <Button
              type="submit"
              disabled={busy}
              variant={invitation ? "default" : "outline"}
            >
              {invitation ? "Aceitar e autorizar" : "Conferir convite"}
            </Button>
          </form>
          {state.data && (
            <form
              className="space-y-3 rounded-lg border p-4"
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                void action(
                  {
                    action: "contact",
                    email: String(form.get("email")).trim() || null,
                    whatsapp:
                      String(form.get("whatsapp")).replace(/\D/g, "") || null,
                  },
                  "Contatos atualizados.",
                );
              }}
            >
              <h3 className="font-medium">Contatos opcionais</h3>
              <p className="text-sm text-muted-foreground">
                Só aparecem para planejadores autorizados.
              </p>
              <div className="space-y-1.5">
                <Label htmlFor="planner-contact-email">E-mail</Label>
                <Input
                  id="planner-contact-email"
                  name="email"
                  type="email"
                  maxLength={254}
                  defaultValue={state.data.contact.email ?? ""}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="planner-contact-whatsapp">
                  WhatsApp com DDI
                </Label>
                <Input
                  id="planner-contact-whatsapp"
                  name="whatsapp"
                  type="tel"
                  maxLength={22}
                  defaultValue={state.data.contact.whatsapp ?? ""}
                  placeholder="+55 21 99999-9999"
                />
              </div>
              <Button type="submit" disabled={busy} variant="outline">
                Salvar contatos
              </Button>
            </form>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

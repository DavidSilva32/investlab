"use client";

import Link from "next/link";
import { type SyntheticEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getApiMessage } from "@/lib/api-message";

type PendingSetup = { key: string; recoveryCodes: string[] };

function isPendingSetup(value: unknown): value is PendingSetup {
  return (
    !!value &&
    typeof value === "object" &&
    "key" in value &&
    typeof value.key === "string" &&
    "recoveryCodes" in value &&
    Array.isArray(value.recoveryCodes) &&
    value.recoveryCodes.every((code: unknown) => typeof code === "string")
  );
}

export function AuthenticatorSetup({
  enabled,
  onActivated,
}: {
  enabled: boolean;
  onActivated?: () => void;
}) {
  const [pending, setPending] = useState<PendingSetup>();
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);
  const recoveryRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (pending) codeRef.current?.focus();
    if (recoveryCodes) recoveryRef.current?.focus();
  }, [pending, recoveryCodes]);

  async function submit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = pending
      ? { step: "activate", code: String(form.get("code") ?? "").trim() }
      : { step: "begin", password: String(form.get("password") ?? "") };
    setBusy(true);
    setError(undefined);
    try {
      const response = await fetch("/api/admin/authenticator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify(input),
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        setError(
          getApiMessage(payload, "Não foi possível configurar o autenticador."),
        );
        return;
      }
      if (
        pending &&
        payload &&
        typeof payload === "object" &&
        "ok" in payload &&
        payload.ok === true
      ) {
        setRecoveryCodes(pending.recoveryCodes);
        setPending(undefined);
        onActivated?.();
      } else if (!pending && isPendingSetup(payload)) {
        setPending(payload);
      } else {
        setError("Não foi possível configurar o autenticador.");
      }
    } catch {
      setError("Não foi possível configurar o autenticador. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  if (recoveryCodes) {
    return (
      <section className="space-y-4">
        <h2 ref={recoveryRef} tabIndex={-1} className="text-lg font-semibold">
          Guarde seus códigos de recuperação
        </h2>
        <p className="text-sm text-muted-foreground">
          O autenticador está ativo. Guarde estes códigos em um local seguro
          antes de sair. Cada um só funciona uma vez.
        </p>
        <ul className="grid max-w-sm grid-cols-2 gap-2 rounded-lg bg-muted p-3 font-mono text-sm">
          {recoveryCodes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
        <Button asChild>
          <Link href="/entrar">Entrar novamente</Link>
        </Button>
      </section>
    );
  }
  if (enabled) {
    return <p role="status">Aplicativo autenticador ativo.</p>;
  }
  return (
    <form
      key={pending ? "activate" : "begin"}
      onSubmit={submit}
      className="max-w-md space-y-4"
    >
      {pending ? (
        <>
          <p className="text-sm text-muted-foreground">
            No aplicativo autenticador, escolha adicionar uma conta manualmente.
            Digite esta chave e confirme com o código de seis números.
          </p>
          <label htmlFor="authenticator-key" className="text-sm font-medium">
            Chave de configuração
          </label>
          <Input
            id="authenticator-key"
            className="font-mono"
            readOnly
            value={pending.key}
            onFocus={(event) => event.currentTarget.select()}
          />
          <label htmlFor="setup-code" className="text-sm font-medium">
            Código do aplicativo
          </label>
          <Input
            id="setup-code"
            name="code"
            ref={codeRef}
            autoComplete="one-time-code"
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            required
          />
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Primeiro, confirme sua senha. Depois, vincule o aplicativo
            autenticador.
          </p>
          <label htmlFor="setup-password" className="text-sm font-medium">
            Sua senha
          </label>
          <Input
            id="setup-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} type="submit">
          {busy ? "Aguarde..." : pending ? "Ativar autenticador" : "Continuar"}
        </Button>
        {pending && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => {
              setPending(undefined);
              setError(undefined);
            }}
          >
            Cancelar
          </Button>
        )}
      </div>
    </form>
  );
}

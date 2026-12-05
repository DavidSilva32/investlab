"use client";

import { type SyntheticEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getApiMessage } from "@/lib/api-message";

export function AuthenticatorChallenge({
  onVerified,
  onRestart,
}: {
  onVerified: () => void;
  onRestart: () => void;
}) {
  const [useRecovery, setUseRecovery] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const field = useRecovery ? "Código de recuperação" : "Código do aplicativo";

  const codeInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    codeInput.current?.focus();
  }, [field]);

  async function verify(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(
      new FormData(event.currentTarget).get("code") ?? "",
    ).trim();
    setBusy(true);
    setError(undefined);
    try {
      const response = await fetch("/api/auth/confirm-authenticator", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          code,
          method: useRecovery ? "recovery" : "totp",
        }),
      });
      const body: unknown = await response.json();
      if (
        response.ok &&
        typeof body === "object" &&
        body !== null &&
        "ok" in body &&
        body.ok === true
      ) {
        onVerified();
      } else {
        setError(getApiMessage(body, "Não foi possível confirmar o código."));
      }
    } catch {
      setError("Não foi possível confirmar o código. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <form key={field} onSubmit={verify} className="space-y-4">
        <div className="space-y-2">
          <label className="text-sm font-medium" htmlFor="authenticator-code">
            {field}
          </label>
          <Input
            id="authenticator-code"
            ref={codeInput}
            name="code"
            autoComplete="one-time-code"
            autoCapitalize="none"
            spellCheck={false}
            inputMode={useRecovery ? "text" : "numeric"}
            pattern={useRecovery ? undefined : "[0-9]{6}"}
            maxLength={useRecovery ? 40 : 6}
            required
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button className="w-full" disabled={busy} type="submit">
          {busy ? "Confirmando..." : "Confirmar código"}
        </Button>
      </form>
      <div className="flex flex-wrap justify-between gap-2">
        <Button
          variant="link"
          className="h-auto p-0"
          disabled={busy}
          onClick={() => {
            setError(undefined);
            setUseRecovery((previous) => !previous);
          }}
        >
          {useRecovery
            ? "Usar aplicativo autenticador"
            : "Usar código de recuperação"}
        </Button>
        <Button
          variant="link"
          className="h-auto p-0"
          disabled={busy}
          onClick={onRestart}
        >
          Voltar ao login
        </Button>
      </div>
    </div>
  );
}

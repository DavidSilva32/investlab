"use client";

import { useState } from "react";
import { notifyAchievementsUpdated } from "@/components/achievements/achievement-host";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api-client";

const messages = {
  earned: "Farol da Reserva conquistado.",
  "already-earned": "Seu Farol da Reserva já está na coleção.",
  "balance-unavailable":
    "Registre o saldo observado da reserva com uma data que cubra o último mês conferido.",
  "expenses-unverified":
    "Confira as despesas essenciais pagas e as respectivas fontes nos últimos três meses encerrados.",
  "below-threshold":
    "O saldo informado ainda não alcançou a meta conferida para o Farol.",
  "crossing-unproven":
    "Não foi possível comprovar que o saldo cruzou a meta com a mesma evidência. Alterar a meta ou a declaração não libera o Farol.",
} as const;

export function ReserveAchievementCheck({ owner }: { owner: string }) {
  const [status, setStatus] = useState<keyof typeof messages | "error" | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  async function verify() {
    setBusy(true);
    setStatus(null);
    try {
      const result = await apiRequest<{ status: keyof typeof messages }>(
        "/api/portfolio/achievements/reserve",
        { method: "POST", headers: { "x-portfolio-expected-owner": owner } },
        "Não foi possível verificar o Farol agora.",
      );
      setStatus(result.status);
      if (result.status === "earned") notifyAchievementsUpdated();
    } catch {
      setStatus("error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1" data-achievement-blocker={busy || undefined}>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() => void verify()}
      >
        {busy ? "Verificando…" : "Verificar Farol da Reserva"}
      </Button>
      {status && (
        <p role="status" className="text-sm text-muted-foreground">
          {status === "error"
            ? "Não foi possível verificar o Farol agora."
            : messages[status]}
        </p>
      )}
    </div>
  );
}

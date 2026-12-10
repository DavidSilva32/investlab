"use client";
import { useState } from "react";
import { CalendarDays } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/confirm-action-dialog";
import { Card, CardHeader, CardContent, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  comparePlannerReview,
  plannerCurrency,
  plannerMeetingSummary,
} from "@/lib/planner-summary";

// Valores declarados pela cliente fictícia, independentes do saldo da carteira.
const declaredContributions = { previous: "0", current: "80000" };

const previous = {
  referenceDate: "2026-10-31",
  savedAt: "2026-11-01T12:00:00Z",
  complete: true,
  knownValueCents: "4200000",
};
const current = {
  referenceDate: "2026-11-30",
  savedAt: "2026-12-01T12:00:00Z",
  complete: true,
  knownValueCents: "4455000",
};
const exampleSummary = plannerMeetingSummary({
  name: "Marina Costa",
  current,
  previous,
  sources: [
    {
      source: "Extrato fictício",
      referenceDate: current.referenceDate,
    },
  ],
  goals: [{ name: "Reserva de emergência" }],
});

export function PlannerDemo() {
  const [draft, setDraft] = useState<string | null>(null);
  const [restoreOpen, setRestoreOpen] = useState(false);

  function restoreDraft() {
    setDraft(exampleSummary);
    setRestoreOpen(false);
  }
  return (
    <Card
      id="mesa-do-planejador"
      className="mt-8 scroll-mt-5 border-primary/20 bg-gradient-to-br from-primary/10 via-card to-card"
    >
      <CardHeader>
        <Badge variant="outline" className="w-fit gap-1">
          <CalendarDays aria-hidden="true" className="size-3.5" /> Para
          planejadores financeiros
        </Badge>
        <CardTitle>
          <h2 className="mt-2 text-2xl">Prepare uma reunião de exemplo</h2>
        </CardTitle>
        <p className="max-w-lg text-sm text-muted-foreground">
          Veja o que mudou na carteira e gere um resumo para revisar. Os dados
          são fictícios. Nada é salvo ou enviado.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border bg-card p-4">
            <p className="text-sm text-muted-foreground">Cliente fictícia</p>
            <p className="font-semibold">Marina Costa</p>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <p className="text-sm text-muted-foreground">
              Carteira em 30/11/2026
            </p>
            <p className="font-semibold tabular-nums">
              {plannerCurrency(current.knownValueCents)}
            </p>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <p className="text-sm text-muted-foreground">
              Desde a revisão de outubro
            </p>
            <p className="font-semibold tabular-nums">
              {plannerCurrency(comparePlannerReview(current, previous))}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-2 rounded-xl border bg-card px-4 py-3">
          <div>
            <p className="text-sm font-medium">
              Aportes informados pela cliente
            </p>
            <p className="text-xs text-muted-foreground">
              Separados da variação do saldo da carteira.
            </p>
          </div>
          <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <div className="flex items-baseline gap-2">
              <dt className="text-muted-foreground">Outubro</dt>
              <dd className="font-medium tabular-nums">
                {plannerCurrency(declaredContributions.previous)}
              </dd>
            </div>
            <div className="flex items-baseline gap-2">
              <dt className="text-muted-foreground">Novembro</dt>
              <dd className="font-semibold tabular-nums">
                {plannerCurrency(declaredContributions.current)}
              </dd>
            </div>
          </dl>
        </div>
        {draft === null ? (
          <Button onClick={() => setDraft(exampleSummary)}>
            Gerar resumo de exemplo
          </Button>
        ) : draft === exampleSummary ? (
          <Button variant="outline" disabled>
            Restaurar resumo de exemplo
          </Button>
        ) : (
          <ConfirmActionDialog
            open={restoreOpen}
            onOpenChange={setRestoreOpen}
            triggerLabel="Restaurar resumo de exemplo"
            title="Descartar suas alterações?"
            description="Isso substitui o texto editado pelo resumo de exemplo."
            confirmLabel="Restaurar exemplo"
            onConfirm={restoreDraft}
          />
        )}
        {draft !== null && (
          <div className="space-y-2">
            <Label htmlFor="demo-draft">Resumo para revisar</Label>
            <Textarea
              id="demo-draft"
              rows={7}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

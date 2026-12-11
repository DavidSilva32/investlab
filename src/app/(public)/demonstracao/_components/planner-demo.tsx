"use client";
import { useCallback, useRef, useState } from "react";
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

const scenarios = {
  complete: { name: "Marina Costa", label: "Revisão mensal" },
  first: { name: "Ana Lima", label: "Primeira revisão" },
} as const;

type Scenario = keyof typeof scenarios;

const firstReviewSummary = [
  "Primeira revisão de Ana Lima",
  "Aporte deste mês: não informado.",
  "Carteira: sem data de referência.",
  "Ainda não há revisão anterior para comparar.",
  "Próximo passo: combinar quais informações serão trazidas para a próxima reunião.",
].join("\n\n");

export function PlannerDemo() {
  const [scenario, setScenario] = useState<Scenario>("complete");
  const [drafts, setDrafts] = useState<Record<Scenario, string | null>>({
    complete: null,
    first: null,
  });
  const draft = drafts[scenario];
  const [restoreOpen, setRestoreOpen] = useState(false);
  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  const focusAfterGenerate = useRef(false);
  const focusAfterRestore = useRef(false);

  const attachEditor = useCallback((element: HTMLTextAreaElement | null) => {
    editorRef.current = element;
    if (element && focusAfterGenerate.current) {
      focusAfterGenerate.current = false;
      element.focus();
    }
  }, []);

  const first = scenario === "first";
  const original = first ? firstReviewSummary : exampleSummary;

  function setDraft(value: string) {
    setDrafts((previous) => ({ ...previous, [scenario]: value }));
  }

  function restoreDraft() {
    focusAfterRestore.current = true;
    setDraft(original);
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
          Escolha um cenário e prepare um resumo. Os dados são fictícios. Nada é
          salvo ou enviado.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Cenário fictício</legend>
          <div className="flex flex-wrap gap-2">
            {(["complete", "first"] as const).map((choice) => (
              <Button
                key={choice}
                type="button"
                variant={scenario === choice ? "default" : "outline"}
                aria-pressed={scenario === choice}
                onClick={() => setScenario(choice)}
              >
                {scenarios[choice].label}
              </Button>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border bg-card p-4">
            <p className="text-sm text-muted-foreground">Cliente fictícia</p>
            <p className="font-semibold">{scenarios[scenario].name}</p>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <p className="text-sm text-muted-foreground">
              {first ? "Carteira" : "Carteira em 30/11/2026"}
            </p>
            <p className="font-semibold tabular-nums">
              {first
                ? "Sem data de referência"
                : plannerCurrency(current.knownValueCents)}
            </p>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <p className="text-sm text-muted-foreground">
              {first ? "Histórico" : "Desde a revisão de outubro"}
            </p>
            <p className="font-semibold tabular-nums">
              {first
                ? "Sem revisão anterior"
                : plannerCurrency(comparePlannerReview(current, previous))}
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
            {!first && (
              <div className="flex items-baseline gap-2">
                <dt className="text-muted-foreground">Outubro</dt>
                <dd className="font-medium tabular-nums">
                  {plannerCurrency(declaredContributions.previous)}
                </dd>
              </div>
            )}
            <div className="flex items-baseline gap-2">
              <dt className="text-muted-foreground">
                {first ? "Este mês" : "Novembro"}
              </dt>
              <dd className="font-semibold tabular-nums">
                {first
                  ? "Não informado"
                  : plannerCurrency(declaredContributions.current)}
              </dd>
            </div>
          </dl>
        </div>
        {draft === null ? (
          <Button
            onClick={() => {
              focusAfterGenerate.current = true;
              setDraft(original);
            }}
          >
            Gerar resumo de exemplo
          </Button>
        ) : draft === original ? (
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
            onCloseAutoFocus={(event) => {
              if (!focusAfterRestore.current) return;
              focusAfterRestore.current = false;
              event.preventDefault();
              editorRef.current?.focus();
            }}
          />
        )}
        {draft !== null && (
          <div className="space-y-2">
            <Label htmlFor="demo-draft">Resumo para revisar</Label>
            <Textarea
              id="demo-draft"
              ref={attachEditor}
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

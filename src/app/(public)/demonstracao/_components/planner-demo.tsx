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
const nextStep = {
  complete: "Marina confere os aportes de novembro até 7/12.",
  first: "Ana traz um extrato com data até a próxima reunião.",
};

const exampleSummary =
  plannerMeetingSummary({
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
  }) + `\n\nPróximo passo de exemplo: ${nextStep.complete}`;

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
  `Próximo passo de exemplo: ${nextStep.first}`,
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
          Dados fictícios. Nada é salvo ou enviado.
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
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <div>
            <p className="text-xs text-muted-foreground">Cliente fictícia</p>
            <p className="font-semibold">{scenarios[scenario].name}</p>
          </div>
          {!first && (
            <p className="text-sm text-muted-foreground">
              Carteira em 30/11/2026:{" "}
              <span className="font-medium tabular-nums text-foreground">
                {plannerCurrency(current.knownValueCents)}
              </span>
            </p>
          )}
        </div>
        <dl className="grid gap-2 sm:grid-cols-3">
          <div className="min-w-0 rounded-xl border bg-card p-3">
            <dt className="text-xs font-medium text-muted-foreground">
              O que mudou
            </dt>
            <dd className="mt-1 text-sm font-semibold tabular-nums">
              {first
                ? "Sem revisão anterior"
                : plannerCurrency(comparePlannerReview(current, previous))}
            </dd>
            {!first && (
              <dd className="text-xs text-muted-foreground">
                Variação do saldo desde outubro
              </dd>
            )}
          </div>
          <div className="min-w-0 rounded-xl border bg-card p-3">
            <dt className="text-xs font-medium text-muted-foreground">
              O que falta
            </dt>
            <dd className="mt-1 text-sm font-semibold">
              {first
                ? "Sem data de referência"
                : "Separar aportes de rendimento."}
            </dd>
          </div>
          <div className="min-w-0 rounded-xl border border-primary/20 bg-primary/5 p-3">
            <dt className="text-xs font-medium text-muted-foreground">
              Próximo passo de exemplo
            </dt>
            <dd className="mt-1 text-sm font-semibold">{nextStep[scenario]}</dd>
          </div>
        </dl>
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

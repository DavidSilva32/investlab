"use client";
import { useState } from "react";
import { CalendarDays } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardContent, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  comparePlannerReview,
  plannerCurrency,
  plannerMeetingSummary,
} from "@/lib/planner-summary";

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
export function PlannerDemo() {
  const [draft, setDraft] = useState<string | null>(null);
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
        <Button
          onClick={() =>
            setDraft(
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
              }),
            )
          }
        >
          Gerar resumo de exemplo
        </Button>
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

"use client";

import { useId, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export function MeetingDraft({
  template,
  copy,
  children,
  save,
  busy = false,
}: {
  template: string;
  copy: (text: string, success: string) => Promise<void>;
  children: ReactNode;
  save?: (text: string) => Promise<unknown>;
  busy?: boolean;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <section aria-label="Resumo da reunião" className="min-w-0 space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          disabled={draft !== null}
          onClick={() => setDraft(template)}
        >
          Gerar resumo
        </Button>
        {children}
      </div>
      {draft !== null && (
        <div className="space-y-2 rounded-xl border bg-muted/30 p-3">
          <Label htmlFor={id}>Resumo para revisar</Label>
          <p id={id + "-hint"} className="text-sm text-muted-foreground">
            Edite antes de copiar. Guardar no histórico mantém o resumo privado
            e não envia nada ao cliente.
          </p>
          <Textarea
            id={id}
            aria-describedby={id + "-hint"}
            rows={10}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!draft.trim()}
            onClick={() => void copy(draft, "Resumo copiado.")}
          >
            Copiar resumo
          </Button>
          {save && (
            <Button
              type="button"
              className="ml-2"
              size="sm"
              disabled={!draft.trim() || busy}
              onClick={() => {
                const submitted = draft;
                void save(submitted).then((result) => {
                  if (result) {
                    setDraft((current) =>
                      current === submitted ? null : current,
                    );
                  }
                });
              }}
            >
              Guardar no histórico
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

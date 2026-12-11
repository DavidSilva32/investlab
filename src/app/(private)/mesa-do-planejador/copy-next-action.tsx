"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";

export function CopyNextAction({
  text,
  dueDate,
}: {
  text: string;
  dueDate: string | null;
}) {
  const [showPreview, setShowPreview] = useState(false);
  const [status, setStatus] = useState("");
  const preview = useRef<HTMLTextAreaElement>(null);
  const action = text.trim();
  if (!action) return null;

  const content = dueDate
    ? `Próximo passo: ${action}\nPrazo: ${dueDate.split("-").reverse().join("/")}`
    : `Próximo passo: ${action}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(content);
      setStatus("Combinado copiado.");
    } catch {
      preview.current?.focus();
      preview.current?.select();
      setStatus(
        "Não deu para copiar automaticamente. Copie o texto selecionado.",
      );
    }
  }

  return (
    <div className="min-w-0 space-y-2">
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-expanded={showPreview}
        onClick={() => {
          setShowPreview(!showPreview);
          setStatus("");
        }}
      >
        {showPreview ? "Ocultar prévia" : "Preparar cópia"}
      </Button>
      {showPreview && (
        <div className="min-w-0 space-y-2">
          <textarea
            ref={preview}
            aria-label="Prévia do combinado"
            className="block w-full min-w-0 resize-y rounded-md border bg-background p-2 text-sm"
            readOnly
            rows={3}
            value={content}
          />
          <Button type="button" size="sm" onClick={() => void copy()}>
            Copiar combinado
          </Button>
          <p role="status" className="text-sm text-muted-foreground">
            {status}
          </p>
        </div>
      )}
    </div>
  );
}

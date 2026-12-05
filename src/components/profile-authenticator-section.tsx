"use client";

import { useId, useState } from "react";
import { AuthenticatorSetup } from "@/app/(private)/admin/seguranca/_components/authenticator-setup";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

export function ProfileAuthenticatorSection({ enabled }: { enabled: boolean }) {
  const headingId = useId();
  const [open, setOpen] = useState(false);
  const [activated, setActivated] = useState(false);
  const isEnabled = enabled || activated;

  return (
    <section aria-labelledby={headingId} className="mt-4 border-t pt-4">
      <Collapsible open={open} onOpenChange={setOpen}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id={headingId} className="text-sm font-semibold">
              Verificação em duas etapas
            </h2>
            <p role="status" className="text-sm text-muted-foreground">
              {isEnabled ? "Ativada" : "Desativada"}
            </p>
          </div>
          <CollapsibleTrigger asChild>
            <Button type="button" variant="outline">
              {open ? "Ocultar configuração" : "Configurar"}
            </Button>
          </CollapsibleTrigger>
        </div>
        <CollapsibleContent className="pt-3">
          <AuthenticatorSetup
            enabled={isEnabled}
            onActivated={() => setActivated(true)}
          />
        </CollapsibleContent>
      </Collapsible>
    </section>
  );
}

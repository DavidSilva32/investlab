"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown, CirclePlay } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export function LandingDemoVideo() {
  const [open, setOpen] = useState(false);
  const [summary, setSummary] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  function showTextAlternative() {
    setUnavailable(true);
    setSummary(true);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setSummary(false);
          setUnavailable(false);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="min-h-11 w-fit gap-2 px-1"
        >
          <CirclePlay aria-hidden="true" className="size-4" />
          Ver o InvestLab em 1 minuto
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Veja como funciona</DialogTitle>
          <DialogDescription>
            Um passeio pela demonstração, com dados fictícios.
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <video
            aria-label="Demonstração em vídeo do InvestLab"
            className="aspect-video w-full rounded-lg bg-black"
            controls
            playsInline
            preload="none"
            poster="/videos/visita-investlab.webp"
            onError={showTextAlternative}
          >
            <source
              src="/videos/visita-investlab.mp4"
              type="video/mp4"
              onError={showTextAlternative}
            />
            <track
              kind="captions"
              src="/videos/visita-investlab.pt-BR.vtt"
              srcLang="pt-BR"
              label="Português (Brasil)"
            />
          </video>
        ) : null}
        {unavailable ? (
          <p role="status" className="text-sm">
            O vídeo não carregou. Você pode ler o resumo ou abrir a
            demonstração.
          </p>
        ) : null}
        <Collapsible open={summary} onOpenChange={setSummary}>
          <CollapsibleTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              className="group min-h-11 justify-start px-0"
            >
              Ler resumo do vídeo
              <ChevronDown
                aria-hidden="true"
                className="size-4 transition group-data-[state=open]:rotate-180"
              />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-2 text-sm">
            <p>
              Em <strong>Meu mês</strong>, veja o que entrou, o que saiu e a
              diferença entre os registros.
            </p>
            <p>
              Em <strong>Reserva</strong>, veja quanto da meta já foi atingido.
            </p>
            <p>
              Na demonstração, você pode explorar sem criar conta ou conectar um
              banco.
            </p>
          </CollapsibleContent>
        </Collapsible>
        <Button asChild className="min-h-11 w-fit">
          <Link href="/demonstracao">
            Testar sem cadastro{" "}
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </Button>
      </DialogContent>
    </Dialog>
  );
}

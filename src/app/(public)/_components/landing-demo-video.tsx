"use client";

import { useRef, useState } from "react";
import { ChevronDown, CirclePlay } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

export function LandingDemoVideo() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const [summary, setSummary] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  function showTextAlternative() {
    setUnavailable(true);
    setSummary(true);
  }

  function play() {
    // The Play button only exists beside the mounted video.
    const video = videoRef.current!;
    void video
      .play()
      .then(() => video.focus())
      .catch(showTextAlternative);
  }

  return (
    <section
      aria-labelledby="landing-demo-title"
      className="min-w-0 overflow-hidden rounded-2xl border border-primary/15 bg-card shadow-xl shadow-primary/10"
    >
      <h2 id="landing-demo-title" className="sr-only">
        Veja o InvestLab em funcionamento
      </h2>
      <div className="relative aspect-video bg-black">
        <video
          ref={videoRef}
          tabIndex={started ? 0 : -1}
          aria-label="Demonstração em vídeo do InvestLab"
          className="block size-full"
          controls={started}
          playsInline
          preload="none"
          poster="/videos/visita-investlab.webp"
          onPlay={() => setStarted(true)}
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
        {!started && !unavailable ? (
          <Button
            type="button"
            variant="ghost"
            onClick={play}
            className="absolute inset-0 size-full flex-col justify-center gap-2 rounded-none bg-black/45 text-white hover:bg-black/55 hover:text-white focus-visible:ring-inset"
          >
            <CirclePlay
              aria-hidden="true"
              className="size-14 drop-shadow sm:size-16"
            />
            Ver o InvestLab em 1 minuto
          </Button>
        ) : null}
      </div>
      <div className="px-4 py-1 sm:px-5">
        {unavailable ? (
          <p role="status" className="pt-3 text-sm">
            O vídeo não carregou. Você pode ler o resumo ou testar sem cadastro.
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
          <CollapsibleContent className="space-y-2 pb-4 text-sm">
            <p>
              No <strong>Painel</strong>, veja quanto entrou, quanto saiu e
              quanto sobrou nos seus registros.
            </p>
            <p>
              Em <strong>Finanças</strong>, registre uma compra e confira o que
              mudou no mês.
            </p>
            <p>
              Na demonstração, você pode explorar sem criar conta ou conectar um
              banco.
            </p>
          </CollapsibleContent>
        </Collapsible>
      </div>
    </section>
  );
}

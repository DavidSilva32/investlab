"use client";

import { useId, useRef, useState } from "react";
import { ChevronDown, CirclePlay } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

type AssetClassLearningVideoProps = {
  label: string;
  src: string;
  poster: string;
  captions: string;
  summary: readonly string[];
  onGoToExercise: () => void;
};

export function AssetClassLearningVideo({
  label,
  src,
  poster,
  captions,
  summary,
  onGoToExercise,
}: AssetClassLearningVideoProps) {
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const player = useRef<HTMLVideoElement>(null);
  const videoId = useId();

  function showFallback() {
    setFailed(true);
    setOpen(true);
  }

  return (
    <section
      aria-label={`Aula em vídeo: ${label}`}
      className="overflow-hidden rounded-2xl border border-border/70 bg-foreground/[0.03] shadow-sm"
    >
      <div className="flex items-center gap-2 border-b border-border/60 px-3 py-2.5 sm:px-4">
        <CirclePlay aria-hidden="true" className="size-4 text-primary" />
        <h4 className="text-sm font-semibold">Assista à aula</h4>
      </div>
      <video
        ref={player}
        id={videoId}
        className="aspect-video w-full bg-black"
        controls
        playsInline
        preload="none"
        poster={poster}
        aria-label={`Vídeo educativo: ${label}`}
        onPlaying={() => setFailed(false)}
        onError={showFallback}
      >
        <source src={src} type="video/mp4" onError={showFallback} />
        <track
          kind="captions"
          src={captions}
          srcLang="pt-BR"
          label="Português (Brasil)"
        />
        Seu navegador não oferece suporte à reprodução de vídeo.
      </video>
      <div className="space-y-2 px-3 py-2.5 sm:px-4">
        {failed ? (
          <div className="space-y-1">
            <p role="status" className="text-sm">
              O vídeo não carregou. Você pode ler o resumo e fazer o exercício.
            </p>
            <Button
              type="button"
              variant="outline"
              aria-controls={videoId}
              onClick={() => {
                const video = player.current;
                video?.load();
                void video?.play().catch(showFallback);
              }}
            >
              Tentar novamente
            </Button>
          </div>
        ) : null}
        <Collapsible open={open} onOpenChange={setOpen}>
          <CollapsibleTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              className="group min-h-11 w-full justify-between px-2"
            >
              Ler resumo da aula
              <ChevronDown
                aria-hidden="true"
                className="size-4 transition-transform group-data-[state=open]:rotate-180"
              />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-3 px-2 pb-2 pt-1">
            <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed">
              {summary.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
            <Button type="button" variant="secondary" onClick={onGoToExercise}>
              Ir para o exercício
            </Button>
          </CollapsibleContent>
        </Collapsible>
      </div>
    </section>
  );
}

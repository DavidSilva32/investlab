"use client";

import Image from "next/image";
import { Play } from "lucide-react";
import { useRef, useState } from "react";

export function LandingDemoVideo() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  function play() {
    const video = videoRef.current;
    if (!video) return;
    setStarted(true);
    void video.play().catch(() => setUnavailable(true));
  }

  return (
    <figure className="min-w-0 overflow-hidden rounded-2xl border border-white/20 bg-[#0d2036] shadow-2xl">
      <div className="relative aspect-video bg-[#0c1b2c]">
        {!unavailable ? (
          <video
            ref={videoRef}
            aria-label="Visita em vídeo pelo painel do InvestLab"
            aria-hidden={!started}
            tabIndex={started ? 0 : -1}
            className={
              started
                ? "block size-full object-contain focus-visible:outline-white"
                : "invisible block size-full"
            }
            controls={started}
            muted
            playsInline
            preload="none"
            poster="/videos/visita-investlab.webp"
            onError={() => setUnavailable(true)}
            onPlaying={() => videoRef.current?.focus()}
          >
            <source
              src="/videos/visita-investlab.mp4"
              type="video/mp4"
              onError={() => setUnavailable(true)}
            />
            <track
              kind="captions"
              src="/videos/visita-investlab.pt-BR.vtt"
              srcLang="pt-BR"
              label="Português (Brasil)"
              default
            />
          </video>
        ) : null}
        {!started || unavailable ? (
          <Image
            alt="Painel do InvestLab com entradas, saídas e resultado do mês"
            className="object-contain"
            fill
            loading="eager"
            fetchPriority="high"
            unoptimized
            sizes="(min-width: 992px) 52vw, 96vw"
            src="/videos/visita-investlab.webp"
          />
        ) : null}
      </div>
      <figcaption className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2 text-sm font-medium text-[#d6e6fc]">
        <span>InvestLab por dentro</span>
        {!started && !unavailable ? (
          <button
            type="button"
            onClick={play}
            className="inline-flex min-h-9 items-center gap-2 rounded-md px-2 font-semibold text-[#9af0d6] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <Play aria-hidden="true" className="size-4" /> Ver vídeo de 35 s
          </button>
        ) : unavailable ? (
          <span role="status">Vídeo indisponível. Veja o painel acima.</span>
        ) : (
          <span>35 s · com legendas</span>
        )}
      </figcaption>
    </figure>
  );
}

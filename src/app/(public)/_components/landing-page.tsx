import Link from "next/link";
import {
  ArrowUpRight,
  ChartNoAxesCombined,
  Target,
  WalletCards,
} from "lucide-react";
import { LandingHeroSection } from "./landing-hero-section";

const steps = [
  {
    icon: WalletCards,
    title: "Entenda seu mês",
    copy: "Veja o que entrou, o que saiu e quanto sobrou dos seus registros.",
  },
  {
    icon: ChartNoAxesCombined,
    title: "Enxergue sua carteira",
    copy: "Reúna suas posições e compare a distribuição com a estratégia que você definiu.",
  },
  {
    icon: Target,
    title: "Transforme metas em plano",
    copy: "Acompanhe a reserva, organize seus objetivos e decida o que vem a seguir.",
  },
];

export function LandingPage() {
  return (
    <main id="inicio">
      <LandingHeroSection />
      <section
        id="produto"
        aria-labelledby="investlab-story"
        className="mx-auto max-w-6xl px-5 py-15 sm:px-8 sm:py-20"
      >
        <h2
          id="investlab-story"
          className="max-w-3xl text-balance text-3xl font-semibold tracking-tight sm:text-5xl"
        >
          Da sobra do mês ao próximo objetivo.
        </h2>
        <ol id="beneficios" className="mt-8 grid gap-4 sm:grid-cols-3">
          {steps.map(({ icon: Icon, title, copy }) => (
            <li
              key={title}
              className="min-w-0 rounded-2xl border border-border bg-card p-5 sm:p-6"
            >
              <Icon aria-hidden="true" className="mb-4 size-6 text-primary" />
              <h3 className="text-lg font-semibold">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {copy}
              </p>
            </li>
          ))}
        </ol>
        <p className="mt-7">
          <Link
            href="/demonstracao#visita-financeira"
            className="inline-flex min-h-11 items-center gap-2 rounded text-sm font-semibold text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4"
          >
            Explorar sem cadastro{" "}
            <ArrowUpRight aria-hidden="true" className="size-4" />
          </Link>
        </p>
        <details className="mt-4 max-w-lg text-sm text-muted-foreground">
          <summary className="w-fit cursor-pointer rounded py-3 font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4">
            Recebi um convite
          </summary>
          <p className="mt-1 leading-6">
            Entre com o e-mail do convite. Depois, abra o link que o planejador
            enviou para conferir o código.
          </p>
          <div className="flex flex-wrap gap-x-4">
            <Link
              href="/entrar"
              className="inline-flex min-h-11 items-center rounded text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4"
            >
              Entrar na minha conta
            </Link>
            <Link
              href="/privacidade-conta#compartilhamento-com-planejador"
              className="inline-flex min-h-11 items-center rounded text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4"
            >
              Já entrei: abrir compartilhamento
            </Link>
          </div>
        </details>
      </section>
    </main>
  );
}

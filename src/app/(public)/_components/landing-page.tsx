import Link from "next/link";
import {
  ArrowUpRight,
  ChartNoAxesCombined,
  Target,
  WalletCards,
} from "lucide-react";
import { LandingHeroSection } from "./landing-hero-section";
import { LandingLearningSection } from "./landing-learning-section";

const month = [
  { label: "Entradas", value: "R$ 5.000", width: "100%", color: "bg-teal-600" },
  { label: "Saídas", value: "R$ 4.200", width: "84%", color: "bg-sky-600" },
];

const allocation = [
  { label: "Renda fixa", value: 40, color: "bg-teal-600" },
  { label: "ETFs internacionais", value: 30, color: "bg-sky-600" },
  { label: "Fundos imobiliários", value: 20, color: "bg-indigo-500" },
  { label: "Sem destino", value: 10, color: "bg-slate-400" },
];

function ProductStory() {
  const card =
    "min-w-0 rounded-2xl border border-slate-200 bg-white p-5 text-slate-950 shadow-sm sm:p-6";
  const barMotion = "motion-safe:animate-[motion-fade-in_450ms_ease-out_both]";

  return (
    <ol id="beneficios" className="mt-8 grid gap-4 lg:grid-cols-3">
      <li className={card}>
        <WalletCards aria-hidden="true" className="mb-3 size-5 text-teal-700" />
        <h3 className="text-lg font-semibold">Entenda seu mês</h3>
        <div className="mt-4 flex items-baseline justify-between gap-2">
          <p className="text-sm text-slate-600">Sobrou no mês</p>
          <p className="text-xl font-semibold text-teal-800 tabular-nums">
            R$ 800
          </p>
        </div>
        <dl className="mt-4 space-y-3 text-sm">
          {month.map(({ label, value, width, color }) => (
            <div key={label}>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-600">{label}</dt>
                <dd className="font-medium tabular-nums">{value}</dd>
              </div>
              <div
                aria-hidden="true"
                className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100"
              >
                <div
                  className={`h-full rounded-full ${color} ${barMotion}`}
                  style={{ width }}
                />
              </div>
            </div>
          ))}
        </dl>
      </li>
      <li className={card}>
        <ChartNoAxesCombined
          aria-hidden="true"
          className="mb-3 size-5 text-teal-700"
        />
        <h3 className="text-lg font-semibold">Enxergue sua carteira</h3>
        <div className="mt-4 flex items-baseline justify-between gap-2">
          <p className="text-sm text-slate-600">Valor em posições</p>
          <p className="text-xl font-semibold tabular-nums">R$ 46.000</p>
        </div>
        <div
          aria-hidden="true"
          className={`mt-3 flex h-2 gap-0.5 overflow-hidden rounded-full ${barMotion}`}
        >
          {allocation.map(({ label, value, color }) => (
            <span key={label} className={color} style={{ flex: value }} />
          ))}
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-x-2 gap-y-1.5 text-xs sm:gap-x-4">
          {allocation.map(({ label, value, color }) => (
            <div key={label} className="flex items-start gap-1.5">
              <span
                aria-hidden="true"
                className={`mt-1 size-1.5 shrink-0 rounded-full ${color}`}
              />
              <dt className="text-slate-600">{label}</dt>
              <dd className="ml-auto font-semibold tabular-nums">{value}%</dd>
            </div>
          ))}
        </dl>
      </li>
      <li className={card}>
        <Target aria-hidden="true" className="mb-3 size-5 text-teal-700" />
        <h3 className="text-lg font-semibold">Transforme metas em plano</h3>
        <p className="mt-4 text-sm text-slate-600">Reserva de emergência</p>
        <p className="mt-1 font-semibold tabular-nums">
          R$ 12.600{" "}
          <span className="text-sm font-normal text-slate-600">
            de R$ 18.000
          </span>
        </p>
        <div
          aria-hidden="true"
          className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"
        >
          <div
            className={`h-full w-[70%] rounded-full bg-teal-600 ${barMotion}`}
          />
        </div>
        <p className="mt-2 text-sm font-medium text-teal-800">70% da meta</p>
      </li>
    </ol>
  );
}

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
        <p className="mt-3 text-sm font-medium text-muted-foreground">
          Veja como funciona · Valores ilustrativos
        </p>
        <ProductStory />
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
      <LandingLearningSection />
    </main>
  );
}

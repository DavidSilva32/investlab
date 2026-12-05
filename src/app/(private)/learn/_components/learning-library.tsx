import { ArrowRight, BookOpen, ListChecks, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { type StrategyAssetClassId } from "@/lib/strategy-allocation";
import {
  assetClassLearningContent,
  getLearningClassHref,
} from "@/lib/asset-class-learning";
import { AssetClassLearningCard } from "./asset-class-learning-card";
import { ReservePractice } from "./reserve-practice";
import { MonthlyBalanceLesson } from "./monthly-balance-lesson";
import { AssetClassLearningDetail } from "./asset-class-learning-detail";

const learningPaths = [
  {
    stage: "01 · Organizar",
    title: "Entenda seu dinheiro",
    monthlyBalance: true,
    subtitle: "Veja quanto entrou, quanto saiu e quanto sobrou.",
    icon: ListChecks,
    links: [{ label: "Abrir Finanças", href: "/financas" }],
  },
  {
    stage: "02 · Poupar",
    title: "Monte sua reserva",
    reservePractice: true,
    subtitle:
      "Separe imprevistos de gastos planejados e use suas despesas essenciais para pensar na meta.",
    icon: ShieldCheck,
    practice:
      "Exemplo fictício: Davi separa aluguel e alimentação dos gastos que pode adiar. Assim, sabe quanto precisa cobrir se a renda parar.",
    links: [
      {
        label: "Abrir minha reserva",
        href: "/carteira?panel=objectives&objective=reserve",
      },
    ],
  },
  {
    stage: "03 · Começar a investir",
    title: "Conheça as classes de ativos",
    subtitle:
      "Aprenda a comparar prazo, liquidez e risco antes de avaliar uma aplicação.",
    icon: BookOpen,
    practice:
      "Exemplo fictício: Luiza pergunta quando poderia resgatar e se o valor pode cair justamente nesse dia.",
    links: [
      {
        label: "Estudar renda fixa",
        href: getLearningClassHref("fixed_income"),
      },
      { label: "Ver todos os cursos", href: "#cursos" },
    ],
  },
];

function LearningPaths() {
  return (
    <section aria-labelledby="learning-paths-title" className="space-y-4">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
          Da organização aos primeiros investimentos
        </p>
        <h2
          id="learning-paths-title"
          className="text-2xl font-bold tracking-tight sm:text-3xl"
        >
          Trilhas de aprendizado
        </h2>
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
          Escolha a etapa que faz sentido hoje. Os exemplos são fictícios e os
          conteúdos não indicam o que comprar.
        </p>
      </header>

      <ol className="grid gap-3 md:grid-cols-3">
        {learningPaths.map(
          ({
            stage,
            title,
            subtitle,
            icon: Icon,
            practice,
            links,
            reservePractice,
            monthlyBalance,
          }) => (
            <li
              key={title}
              className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:p-5"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10">
                  <Icon aria-hidden="true" className="size-4" />
                </span>
                {stage}
              </div>
              <div className="space-y-1">
                <h3 className="font-semibold tracking-tight">{title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {subtitle}
                </p>
              </div>
              {practice ? (
                <p className="rounded-xl bg-muted px-3 py-2 text-sm leading-relaxed text-muted-foreground">
                  {practice}
                </p>
              ) : null}
              {monthlyBalance ? <MonthlyBalanceLesson /> : null}
              {reservePractice ? <ReservePractice /> : null}
              <div className="mt-auto flex flex-wrap items-center gap-x-4">
                {links.map(({ label, href }) => (
                  <Link
                    key={href}
                    href={href}
                    className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                  >
                    {label}
                    <ArrowRight
                      aria-hidden="true"
                      className="size-4 shrink-0"
                    />
                  </Link>
                ))}
              </div>
            </li>
          ),
        )}
      </ol>
    </section>
  );
}

export function LearningLibrary({
  selectedClass,
}: {
  selectedClass: StrategyAssetClassId | null;
}) {
  return (
    <div className="w-full space-y-4">
      <LearningPaths />
      <header
        id="cursos"
        className="flex scroll-mt-20 flex-wrap items-end justify-between gap-2 pt-3"
      >
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
            Aprender
          </p>
          <h2 className="mt-1 text-xl font-bold tracking-tight sm:text-2xl">
            Escolha um curso
          </h2>
        </div>
        <p className="text-xs text-muted-foreground sm:text-sm">
          Aulas visuais e prova final
        </p>
      </header>

      <nav
        aria-label="Cursos por classe de ativos"
        className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2 md:grid md:grid-cols-2 md:overflow-visible 2xl:grid-cols-4"
      >
        {(Object.keys(assetClassLearningContent) as StrategyAssetClassId[]).map(
          (id) => (
            <AssetClassLearningCard
              key={id}
              id={id}
              selected={selectedClass === id}
            />
          ),
        )}
      </nav>
      <AssetClassLearningDetail selectedClass={selectedClass} />
    </div>
  );
}

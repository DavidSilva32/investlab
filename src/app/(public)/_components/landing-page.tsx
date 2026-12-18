import Image from "next/image";
import Link from "next/link";
import {
  ChartNoAxesCombined,
  CircleHelp,
  GraduationCap,
  ShieldCheck,
  Target,
  WalletCards,
} from "lucide-react";
import { LandingHeroSection } from "@/app/(public)/_components/landing-hero-section";
import { LandingLearningSection } from "@/app/(public)/_components/landing-learning-section";
import { LandingPlansSection } from "@/app/(public)/_components/landing-plans-section";
import { LandingProductPreview } from "@/app/(public)/_components/landing-product-preview";
import { Card, CardContent } from "@/components/ui/card";

const benefits = [
  {
    icon: WalletCards,
    title: "Veja o que você tem",
    description:
      "Reúna posições, valores conhecidos e instituições em uma visão de carteira.",
  },
  {
    icon: Target,
    title: "Acompanhe o que importa",
    description:
      "Organize sua reserva e seus objetivos pessoais em um só lugar.",
  },
  {
    icon: ChartNoAxesCombined,
    title: "Entenda o contexto",
    description:
      "Compare a estratégia que você definiu com a distribuição conhecida da carteira.",
  },
  {
    icon: GraduationCap,
    title: "Aprenda no seu ritmo",
    description:
      "Acesse vídeos sobre classes de investimento dentro da plataforma.",
  },
];

export function LandingPage() {
  return (
    <main id="inicio" className="overflow-hidden">
      <LandingHeroSection />
      <section
        id="produto"
        aria-labelledby="landing-product-heading"
        className="scroll-mt-20 bg-muted/30 py-16 sm:py-20"
      >
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto mb-9 max-w-3xl text-center sm:mb-11">
            <p className="text-sm font-semibold uppercase tracking-[0.14em] text-primary">
              Veja por dentro
            </p>
            <h2
              id="landing-product-heading"
              className="mt-3 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl"
            >
              Explore as partes do produto.
            </h2>
            <p className="mt-3 text-base leading-7 text-muted-foreground sm:text-lg">
              Alterne entre posições, objetivos e estratégia. Os nomes e valores
              são fictícios.
            </p>
          </div>
          <LandingProductPreview />
          <section
            aria-labelledby="landing-demo-captures-heading"
            className="mx-auto mt-8 max-w-6xl"
          >
            <h3
              id="landing-demo-captures-heading"
              className="text-xl font-semibold text-foreground"
            >
              Duas cenas da demonstração
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Capturas do InvestLab com dados fictícios.
            </p>
            <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,0.38fr)_minmax(0,1fr)]">
              <figure className="min-w-0 rounded-2xl border border-border bg-card p-3 sm:p-4">
                <Image
                  src="/images/demo/meu-mes.webp"
                  alt="Visita guiada no celular: entram R$ 5.000, saem R$ 4.300 e sobram R$ 700 após uma compra de exemplo."
                  width={716}
                  height={1232}
                  className="mx-auto h-auto w-full max-w-sm rounded-xl border border-border"
                  unoptimized
                />
                <figcaption className="mt-3">
                  <Link
                    href="/demonstracao#visita-financeira"
                    className="inline-flex min-h-11 items-center rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Testar a visão do mês
                  </Link>
                </figcaption>
              </figure>

              <figure className="min-w-0 rounded-2xl border border-border bg-card p-3 sm:p-4">
                <Image
                  src="/images/demo/revisao-planejador.webp"
                  alt="Revisão fictícia no desktop: saldo variou R$ 2.550, a meta é a reserva de emergência e o próximo passo é conferir os aportes."
                  width={1216}
                  height={717}
                  className="hidden h-auto w-full rounded-xl border border-border md:block"
                  unoptimized
                />
                <figcaption className="md:mt-3">
                  <p className="text-sm text-muted-foreground">
                    Veja o que mudou na carteira, a meta da cliente e o
                    combinado para a próxima reunião.
                  </p>
                  <Link
                    href="/demonstracao#mesa-do-planejador"
                    className="inline-flex min-h-11 items-center rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Testar a revisão do planejador
                  </Link>
                </figcaption>
              </figure>
            </div>
          </section>
        </div>
      </section>

      <section
        id="beneficios"
        aria-labelledby="landing-benefits-heading"
        className="scroll-mt-20 py-16 sm:py-20"
      >
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto mb-9 max-w-3xl text-center sm:mb-11">
            <p className="text-sm font-semibold uppercase tracking-[0.14em] text-primary">
              O que muda no dia a dia
            </p>
            <h2
              id="landing-benefits-heading"
              className="mt-3 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl"
            >
              Mais contexto para cuidar do seu dinheiro com calma.
            </h2>
            <p className="mt-3 text-base leading-7 text-muted-foreground">
              Conecte informações que ajudam você a entender sua situação, sem
              transformar uma métrica isolada em decisão automática.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {benefits.map(({ icon: Icon, title, description }, index) => (
              <Card
                key={title}
                className="group border-border/80 transition duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-lg hover:shadow-primary/5"
              >
                <CardContent className="p-5 sm:p-6">
                  <div className="flex items-center justify-between">
                    <span className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                      <Icon aria-hidden="true" className="size-5" />
                    </span>
                    <span
                      aria-hidden="true"
                      className="font-mono text-sm text-muted-foreground/70"
                    >
                      0{index + 1}
                    </span>
                  </div>
                  <h3 className="mt-5 font-semibold text-foreground">
                    {title}
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    {description}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      <LandingLearningSection />
      <LandingPlansSection />
      <section
        aria-labelledby="landing-start-heading"
        className="bg-muted/30 py-16 sm:py-20"
      >
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto mb-9 max-w-3xl text-center">
            <p className="text-sm font-semibold uppercase tracking-[0.14em] text-primary">
              Comece sem complicação
            </p>
            <h2
              id="landing-start-heading"
              className="mt-3 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl"
            >
              Conheça antes de conectar seus dados.
            </h2>
            <p className="mt-3 text-base leading-7 text-muted-foreground">
              A demonstração pública não exige conta e não consulta uma carteira
              real.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {[
              {
                number: "1",
                title: "Explore um exemplo",
                description: "Alterne entre posições, objetivos e estratégia.",
              },
              {
                number: "2",
                title: "Veja se faz sentido",
                description:
                  "Conheça o que a plataforma organiza e como apresenta os dados disponíveis.",
              },
              {
                number: "3",
                title: "Crie sua conta beta",
                description:
                  "Cadastre-se para testar com seus próprios dados por 30 dias.",
              },
            ].map((step) => (
              <Card key={step.number} className="border-border/80 bg-card">
                <CardContent className="flex gap-4 p-5 sm:p-6">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
                    {step.number}
                  </span>
                  <div>
                    <h3 className="font-semibold text-foreground">
                      {step.title}
                    </h3>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">
                      {step.description}
                    </p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
          <div className="mt-7 grid gap-3 rounded-2xl border border-border bg-card p-5 sm:grid-cols-3 sm:p-6">
            {[
              ["Sem conta", "A demonstração é pública"],
              ["Dados fictícios", "Nenhuma carteira real é consultada"],
              ["Você decide", "Explore sem receber recomendação"],
            ].map(([title, description]) => (
              <div key={title} className="flex items-start gap-3">
                <ShieldCheck
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-primary"
                />
                <p className="text-sm">
                  <span className="font-semibold text-foreground">{title}</span>
                  <span className="block text-muted-foreground">
                    {description}
                  </span>
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section aria-labelledby="landing-faq-heading" className="py-16 sm:py-20">
        <div className="mx-auto w-full max-w-4xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8 text-center">
            <p className="flex items-center justify-center gap-2 text-sm font-semibold uppercase tracking-[0.14em] text-primary">
              <CircleHelp aria-hidden="true" className="size-4" />
              Perguntas frequentes
            </p>
            <h2
              id="landing-faq-heading"
              className="mt-3 text-3xl font-semibold tracking-tight text-foreground"
            >
              Antes de explorar
            </h2>
          </div>
          <div className="grid gap-3">
            {[
              [
                "A demonstração usa dados da minha conta?",
                "Não. Ela usa um cenário fictício e não consulta nem altera uma carteira real.",
              ],
              [
                "Como consigo acesso pessoal?",
                "Crie uma conta beta gratuita para usar a plataforma por 30 dias. Depois, ela fica em modo de somente leitura.",
              ],
              [
                "O InvestLab escolhe investimentos por mim?",
                "Não. Você registra sua estratégia; o InvestLab organiza as informações disponíveis para ajudar a entendê-las. As decisões continuam suas.",
              ],
            ].map(([question, answer]) => (
              <Card key={question} className="border-border/80">
                <CardContent className="p-5 sm:p-6">
                  <h3 className="font-semibold text-foreground">{question}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    {answer}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}

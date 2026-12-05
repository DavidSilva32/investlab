import { LandingDemoVideo } from "./landing-demo-video";
import Link from "next/link";
import { ArrowRight, ChartNoAxesCombined, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export function LandingHeroSection() {
  return (
    <section className="relative isolate border-b border-border bg-gradient-to-b from-primary/[0.07] to-background">
      <div className="mx-auto grid w-full max-w-7xl items-center gap-8 px-4 py-8 min-[360px]:py-10 sm:gap-12 sm:px-6 sm:py-16 lg:grid-cols-[1.08fr_0.92fr] lg:px-8 lg:py-24">
        <div className="max-w-2xl">
          <p className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1.5 text-sm font-semibold text-primary">
            <ChartNoAxesCombined aria-hidden="true" className="size-4" />
            Seu assistente financeiro pessoal
          </p>
          <h1 className="mt-5 text-balance text-3xl font-semibold min-[360px]:text-4xl leading-[1.08] tracking-tight text-foreground sm:text-5xl lg:text-6xl">
            Entenda para onde foi seu dinheiro{" "}
            <span className="text-primary">e quanto sobrou no mês.</span>
          </h1>
          <p className="mt-4 max-w-xl text-base leading-6 text-muted-foreground sm:text-lg sm:leading-8">
            Veja o que entrou e saiu, o que falta pagar e como está sua reserva
            de emergência.
          </p>
          <div className="mt-6">
            <Button
              asChild
              size="lg"
              className="min-h-12 w-full shadow-lg shadow-primary/15 min-[360px]:w-auto"
            >
              <Link href="/demonstracao">
                Testar sem cadastro <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <p className="mt-2 text-sm text-muted-foreground">
              Explore com dados fictícios, sem conectar nenhuma conta.
            </p>
          </div>
        </div>

        <Card
          role="region"
          aria-label="Prévia fictícia da vida financeira no InvestLab"
          className="min-w-0 overflow-hidden rounded-2xl border-primary/15 bg-card shadow-xl shadow-primary/10"
        >
          <CardContent className="p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-foreground">
                Seu mês em uma visão
              </h2>
              <span className="rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
                Cenário fictício
              </span>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3">
              <div className="min-w-0 rounded-xl border border-border bg-background p-3">
                <dt className="text-sm text-muted-foreground">
                  Entradas registradas
                </dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums text-foreground sm:text-xl">
                  R$ 5.000
                </dd>
              </div>
              <div className="min-w-0 rounded-xl border border-border bg-background p-3">
                <dt className="text-sm text-muted-foreground">
                  Saídas registradas
                </dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums text-foreground sm:text-xl">
                  R$ 4.200
                </dd>
              </div>
              <div className="col-span-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-xl border border-primary/15 bg-primary/[0.07] p-3">
                <dt className="text-sm font-medium text-foreground">
                  Sobra registrada no mês
                </dt>
                <dd className="text-xl font-semibold tabular-nums text-primary">
                  R$ 800
                </dd>
              </div>
            </dl>
            <p className="mt-2 text-xs text-muted-foreground">
              O que ainda falta pagar não entra nessa sobra.
            </p>
            <div className="mt-5 border-t border-border pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <p className="inline-flex items-center gap-2 font-medium text-foreground">
                  <Target aria-hidden="true" className="size-4 text-primary" />
                  Reserva de emergência
                </p>
                <span className="font-semibold tabular-nums text-primary">
                  75% da meta
                </span>
              </div>
              <div
                aria-hidden="true"
                className="mt-2.5 h-2 overflow-hidden rounded-full bg-muted"
              >
                <div className="h-full w-3/4 rounded-full bg-primary" />
              </div>
              <p className="mt-2 text-sm tabular-nums text-muted-foreground">
                R$ 7.500 de R$ 10.000
              </p>
            </div>
            <div className="mt-4 border-t border-border pt-2">
              <LandingDemoVideo />
            </div>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}

import Link from "next/link";
import { ArrowRight, CalendarDays, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { LandingDemoVideo } from "./landing-demo-video";

const demoBalances = [
  { month: "Outubro", amount: 42_000 },
  { month: "Novembro", amount: 44_550 },
] as const;
const demoBalanceScale = 50_000;
const demoBalanceFormat = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
});

export function LandingHeroSection() {
  return (
    <section className="relative isolate border-b border-border bg-gradient-to-b from-primary/[0.07] to-background">
      <div className="mx-auto grid w-full max-w-7xl items-center gap-8 px-4 py-8 min-[360px]:py-10 sm:gap-12 sm:px-6 sm:py-16 lg:grid-cols-[1.08fr_0.92fr] lg:px-8 lg:py-24">
        <div className="max-w-2xl">
          <p className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1.5 text-sm font-semibold text-primary">
            <CalendarDays aria-hidden="true" className="size-4" />
            Para planejadores financeiros
          </p>
          <h1 className="mt-5 text-balance text-3xl font-semibold min-[360px]:text-4xl leading-[1.08] tracking-tight text-foreground sm:text-5xl lg:text-6xl">
            Veja o que mudou nas finanças.{" "}
            <span className="text-primary">Combine o próximo passo.</span>
          </h1>
          <p className="mt-4 max-w-xl text-base leading-6 text-muted-foreground sm:text-lg sm:leading-8">
            Compare a carteira, acompanhe as metas e prepare a próxima conversa
            com seu cliente.
          </p>
          <div className="mt-6">
            <Button
              asChild
              size="lg"
              className="min-h-12 w-full shadow-lg shadow-primary/15 min-[360px]:w-auto"
            >
              <Link href="/demonstracao#mesa-do-planejador">
                Ver demonstração <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <p className="mt-2 text-sm text-muted-foreground">
              Dados fictícios, sem cadastro.
            </p>
            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1">
              <Link
                href="/demonstracao#visita-financeira"
                className="inline-flex min-h-11 items-center rounded-md text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Organizar minhas finanças
              </Link>
              <details className="min-w-0">
                <summary className="w-fit cursor-pointer rounded-md py-3 text-sm font-medium leading-5 text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  Recebi um convite
                </summary>
                <div className="mt-1 max-w-sm space-y-2 rounded-xl border border-border bg-card p-3 text-sm text-muted-foreground">
                  <p>
                    Entre com o e-mail do convite. Depois, abra o link que o
                    planejador enviou para conferir o código.
                  </p>
                  <div className="flex flex-wrap gap-x-4">
                    <Link
                      href="/entrar"
                      className="inline-flex min-h-11 items-center rounded-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Entrar na minha conta
                    </Link>
                    <Link
                      href="/privacidade-conta#compartilhamento-com-planejador"
                      className="inline-flex min-h-11 items-center rounded-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Já entrei: abrir compartilhamento
                    </Link>
                  </div>
                </div>
              </details>
            </div>
          </div>
        </div>

        <Card
          role="region"
          aria-labelledby="landing-review-heading"
          className="min-w-0 gap-0 overflow-hidden rounded-3xl border-primary/20 bg-card py-0 shadow-xl shadow-primary/10"
        >
          <CardContent className="p-0">
            <div className="border-b border-border bg-primary/[0.08] p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="inline-flex items-center gap-2 text-sm font-semibold text-primary">
                  <CalendarDays aria-hidden="true" className="size-4" />
                  Mesa do Planejador
                </p>
                <span className="rounded-full border border-border bg-background px-2.5 py-1 text-xs text-muted-foreground">
                  Revisão fictícia
                </span>
              </div>
              <h2
                id="landing-review-heading"
                className="mt-3 text-lg font-semibold tracking-tight text-foreground sm:text-xl"
              >
                Revisão de novembro
              </h2>
            </div>
            <div className="space-y-4 p-4 sm:p-6">
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  O que mudou
                </h3>
                <dl className="mt-2 grid grid-cols-2 gap-2 sm:gap-3">
                  {demoBalances.map(({ month, amount }, index) => (
                    <div
                      key={month}
                      className={
                        index === 0
                          ? "min-w-0 rounded-xl border border-border px-2.5 py-3 sm:p-3"
                          : "min-w-0 rounded-xl border border-primary/20 bg-primary/[0.07] px-2.5 py-3 sm:p-3"
                      }
                    >
                      <dt className="text-xs text-muted-foreground">{month}</dt>
                      <dd className="mt-1">
                        <span
                          className={
                            index === 0
                              ? "text-sm font-semibold tabular-nums text-foreground sm:text-lg"
                              : "text-sm font-semibold tabular-nums text-primary sm:text-lg"
                          }
                        >
                          {demoBalanceFormat.format(amount)}
                        </span>
                        {/* The text carries the same data as these zero-based bars. */}
                        <svg
                          aria-hidden="true"
                          focusable="false"
                          viewBox="0 0 100 4"
                          preserveAspectRatio="none"
                          className="mt-2 block h-1 w-full overflow-hidden rounded-full motion-content-reveal"
                        >
                          <rect
                            width="100"
                            height="4"
                            className="fill-muted-foreground/20"
                          />
                          <rect
                            width={(amount / demoBalanceScale) * 100}
                            height="4"
                            className={
                              index === 0
                                ? "fill-muted-foreground"
                                : "fill-primary"
                            }
                          />
                        </svg>
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-2 text-xs leading-5 text-muted-foreground">
                  A diferença de patrimônio não é só rendimento. O aporte
                  registrado foi de R$ 800.
                </p>
              </div>
              <div className="flex items-start gap-3 border-t border-border pt-4">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                  <Target aria-hidden="true" className="size-4" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-foreground">
                    Próximo passo
                  </h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Revisar a meta da reserva até{" "}
                    <time dateTime="2026-12-12">12 de dezembro</time>.
                  </p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <LandingDemoVideo />

        <Card
          role="region"
          aria-label="Prévia fictícia da vida financeira no InvestLab"
          className="w-full max-w-2xl justify-self-center overflow-hidden rounded-2xl border-primary/15 bg-card"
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
          </CardContent>
        </Card>
      </div>
    </section>
  );
}

import Link from "next/link";
import { ArrowLeft, ArrowRight, ChartNoAxesCombined } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FinancialDemoTour } from "./_components/financial-demo-tour";
import { PortfolioDemo } from "./_components/portfolio-demo";
import { PlannerDemo } from "./_components/planner-demo";
import { publicPageMetadata } from "@/lib/public-seo";

export const metadata = publicPageMetadata("/demonstracao");

export default function DemoPage() {
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      <Link
        href="/apresentacao"
        className="inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Voltar à landing page
      </Link>

      <div className="mt-7 flex flex-col gap-5 border-b border-border pb-7 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="inline-flex items-center gap-2 text-sm font-medium text-primary">
            <ChartNoAxesCombined aria-hidden="true" className="size-4" />
            Prévia interativa · não usa seus dados
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            Experimente organizar seu mês.
          </h1>
          <p className="mt-3 max-w-3xl text-base leading-7 text-muted-foreground">
            Lance uma compra, explore a carteira ou prepare uma reunião sem
            criar conta.
          </p>
        </div>
        <div className="flex shrink-0 flex-col gap-2 sm:items-end">
          <Button asChild variant="outline" className="min-h-11">
            <Link href="/cadastro">
              Criar conta beta gratuita <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
          <Button asChild variant="ghost" className="min-h-11">
            <Link href="/entrar">Já tenho conta</Link>
          </Button>
        </div>
      </div>

      <FinancialDemoTour />
      <PlannerDemo />
      <section
        id="explorar-demonstracao"
        aria-label="Explore a carteira"
        className="scroll-mt-4"
      >
        <PortfolioDemo />
      </section>
    </main>
  );
}

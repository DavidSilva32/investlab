import Link from "next/link";
import { ArrowLeft, ArrowRight, ChartNoAxesCombined } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FinancialDemoTour } from "./_components/financial-demo-tour";
import { PortfolioDemo } from "./_components/portfolio-demo";
import { PlannerDemo } from "./_components/planner-demo";
import { publicPageMetadata } from "@/lib/public-seo";
import styles from "./demo-page.module.css";

export const metadata = publicPageMetadata("/demonstracao");

export default function DemoPage() {
  return (
    <main>
      <section
        id="investlab-hero"
        className={styles.intro}
        aria-labelledby="demo-heading"
      >
        <div className={styles.shell}>
          <Link href="/apresentacao" className={styles.back}>
            <ArrowLeft aria-hidden="true" className="size-4" />
            Voltar à landing page
          </Link>
          <p className={styles.eyebrow}>
            <ChartNoAxesCombined aria-hidden="true" className="size-4" />
            Prévia interativa · não usa seus dados
          </p>
          <h1 id="demo-heading">Experimente organizar seu mês.</h1>
          <p className={styles.lede}>
            Lance uma compra, explore a carteira ou prepare uma reunião sem
            criar conta.
          </p>
          <nav
            aria-label="Escolha por onde começar"
            className={styles.shortcuts}
          >
            <a href="#visita-financeira" className={styles.primary}>
              Começar pelo meu mês <ArrowRight aria-hidden="true" size={16} />
            </a>
            <a href="#explorar-demonstracao">Ver carteira</a>
            <a href="#mesa-do-planejador">Sou planejador financeiro</a>
          </nav>
        </div>
      </section>

      <div className={`${styles.shell} ${styles.workbench}`}>
        <FinancialDemoTour />
        <PlannerDemo />
        <section
          id="explorar-demonstracao"
          aria-label="Explore a carteira"
          className="scroll-mt-4"
        >
          <PortfolioDemo />
        </section>
        <div className={styles.account}>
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
    </main>
  );
}

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { LandingDemoVideo } from "./landing-demo-video";
import styles from "./landing-hero-section.module.css";

export function LandingHeroSection() {
  return (
    <section aria-labelledby="investlab-hero" className={styles.hero}>
      <div aria-hidden="true" className={styles.light} />
      <svg
        aria-hidden="true"
        className={styles.chart}
        viewBox="0 0 680 360"
        fill="none"
      >
        <path d="M0 284 90 260 145 266 225 217 271 236 344 173 406 189 459 149 515 166 556 108 612 116 680 56" />
        <path d="M0 326 90 297 145 308 220 280 271 286 344 254 406 258 466 234 515 241 556 198 612 217 680 173" />
      </svg>
      <div className={styles.layout}>
        <div className={styles.copy}>
          <p className={styles.eyebrow}>FINANÇAS PESSOAIS, COM CLAREZA</p>
          <h1 id="investlab-hero">
            Veja seu dinheiro.
            <br />
            <span>Planeje o próximo passo.</span>
          </h1>
          <p className={styles.intro}>
            Acompanhe o que entrou, o que saiu e como sua carteira aproxima você
            dos seus objetivos.
          </p>
          <div className={styles.actions}>
            <Link
              className={styles.primary}
              href="/demonstracao#visita-financeira"
            >
              Experimentar <ArrowRight aria-hidden="true" size={20} />
            </Link>
            <Link
              className={styles.secondary}
              href="/demonstracao#mesa-do-planejador"
            >
              Sou planejador financeiro
            </Link>
          </div>
        </div>
        <LandingDemoVideo />
      </div>
    </section>
  );
}

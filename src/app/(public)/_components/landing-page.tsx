import Link from "next/link";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import { LandingHeroSection } from "./landing-hero-section";
import { LandingLearningSection } from "./landing-learning-section";
import styles from "./landing-stories.module.css";

const allocation = [
  { label: "Renda fixa", value: 40, color: "#96f0ca" },
  { label: "ETFs internacionais", value: 30, color: "#71b7ff" },
  { label: "Fundos imobiliários", value: 20, color: "#adaaff" },
  { label: "Sem destino", value: 10, color: "#6f859f" },
];

function ProductStory() {
  return (
    <div id="beneficios">
      <article
        className={`${styles.scene} ${styles.month}`}
        aria-labelledby="scene-month"
      >
        <div className={styles.frame}>
          <div className={styles.copy}>
            <p className={styles.kicker}>01 / Seu mês</p>
            <h3 id="scene-month">Entenda seu mês</h3>
            <p>Do que entrou ao que sobrou.</p>
          </div>
          <figure className={styles.flow}>
            <figcaption>O caminho do dinheiro</figcaption>
            <div className={styles.flowBody}>
              <div className={styles.flowIn}>
                <span>Entradas</span>
                <strong>R$ 5.000</strong>
              </div>
              <svg
                className={styles.flowArt}
                aria-hidden="true"
                viewBox="0 0 340 150"
                preserveAspectRatio="none"
              >
                <defs>
                  <linearGradient id="month-expenses">
                    <stop stopColor="#126d69" />
                    <stop offset="1" stopColor="#6192ab" />
                  </linearGradient>
                  <linearGradient id="month-left">
                    <stop stopColor="#16897b" />
                    <stop offset="1" stopColor="#30b288" />
                  </linearGradient>
                </defs>
                <path
                  className={styles.flowBand}
                  fill="url(#month-expenses)"
                  d="M0 47 C155 47 175 8 340 8 L340 78 C175 78 155 117 0 117Z"
                />
                <path
                  className={styles.flowBand}
                  fill="url(#month-left)"
                  d="M0 117 C155 117 175 129 340 129 L340 143 C175 143 155 131 0 131Z"
                />
              </svg>
              <div className={styles.flowOut}>
                <div>
                  <span>Saídas</span>
                  <strong>R$ 4.200</strong>
                </div>
                <div>
                  <span>Sobrou</span>
                  <strong className={styles.leftover}>R$ 800</strong>
                </div>
              </div>
            </div>
            <details className={styles.explain}>
              <summary>
                Como chegamos a esse valor{" "}
                <ChevronDown aria-hidden="true" size={16} />
              </summary>
              <p>
                R$ 5.000 de entradas menos R$ 4.200 de saídas. É o resultado dos
                registros do mês, não o saldo no banco.
              </p>
            </details>
          </figure>
        </div>
      </article>

      <article
        className={`${styles.scene} ${styles.portfolio}`}
        aria-labelledby="scene-portfolio"
      >
        <div className={styles.frame}>
          <div className={styles.copy}>
            <p className={styles.kicker}>02 / Sua carteira</p>
            <h3 id="scene-portfolio">Enxergue sua carteira</h3>
            <p>Veja onde está o que você já investiu.</p>
          </div>
          <figure className={styles.composition}>
            <figcaption>Valor em posições</figcaption>
            <p className={styles.bigValue}>R$ 46.000</p>
            <div className={styles.stack} aria-hidden="true">
              {allocation.map(({ label, value, color }) => (
                <span
                  key={label}
                  style={{ flex: value, backgroundColor: color }}
                />
              ))}
            </div>
            <dl className={styles.assetList}>
              {allocation.map(({ label, value, color }) => (
                <div key={label}>
                  <dt>
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: color }}
                    />
                    {label}
                  </dt>
                  <dd>{value}%</dd>
                </div>
              ))}
            </dl>
          </figure>
        </div>
      </article>

      <article
        className={`${styles.scene} ${styles.goal}`}
        aria-labelledby="scene-goal"
      >
        <div className={styles.frame}>
          <div className={styles.copy}>
            <p className={styles.kicker}>03 / Seu próximo passo</p>
            <h3 id="scene-goal">Transforme metas em plano</h3>
            <p>Saiba quanto já guardou e o que falta.</p>
          </div>
          <figure className={styles.goalArt}>
            <div className={styles.ring}>
              <svg aria-hidden="true" viewBox="0 0 220 220">
                <circle
                  cx="110"
                  cy="110"
                  r="96"
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.16"
                  strokeWidth="15"
                />
                <circle
                  className={styles.ringFill}
                  cx="110"
                  cy="110"
                  r="96"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="15"
                  strokeLinecap="round"
                  pathLength="100"
                  strokeDasharray="70 100"
                  transform="rotate(-90 110 110)"
                />
              </svg>
              <p>
                <strong>70%</strong> da meta
              </p>
            </div>
            <figcaption>
              <p className={styles.goalName}>Reserva de emergência</p>
              <p className={styles.goalValue}>R$ 12.600</p>
              <p>de R$ 18.000</p>
            </figcaption>
          </figure>
        </div>
      </article>
    </div>
  );
}

export function LandingPage() {
  return (
    <main id="inicio">
      <LandingHeroSection />
      <section
        id="produto"
        aria-labelledby="investlab-story"
        className={styles.story}
      >
        <div className={styles.storyIntro}>
          <p>Veja como funciona · Valores ilustrativos</p>
          <h2 id="investlab-story">Da sobra do mês ao próximo objetivo.</h2>
        </div>
        <ProductStory />
        <div className={styles.storyEnd}>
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
              Entre com o e-mail do convite. Depois, abra o link que o
              planejador enviou para conferir o código.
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
        </div>
      </section>
      <LandingLearningSection />
    </main>
  );
}

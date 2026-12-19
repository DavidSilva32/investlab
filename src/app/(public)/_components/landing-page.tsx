import Link from "next/link";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import { LandingHeroSection } from "./landing-hero-section";
import { LandingLearningSection } from "./landing-learning-section";
import { LandingChartMotion } from "./landing-chart-motion";
import styles from "./landing-stories.module.css";

const monthlyHistory = [
  { label: "Out", income: 4_850, expenses: 4_380 },
  { label: "Nov", income: 5_000, expenses: 4_040 },
  { label: "Dez", income: 5_000, expenses: 4_200 },
];
const reais = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  maximumFractionDigits: 0,
});

const annualFundamentals = [
  { label: "Receita", values: [92, 110, 120] },
  { label: "Lucro líquido", values: [12, 15, 18] },
  { label: "Patrimônio líquido", values: [46, 54, 64] },
];
const annualLabels = ["2023", "2024", "2025"];

function ProductStory() {
  return (
    <LandingChartMotion>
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
          <figure className={styles.chartPanel}>
            <figcaption>Histórico realizado</figcaption>
            <div className={styles.monthSummary}>
              <p>Resultado em dezembro</p>
              <strong>R$ 800</strong>
            </div>
            <div className={styles.seriesLegend}>
              <span>Entradas</span>
              <span>Saídas</span>
            </div>
            <ul
              className={styles.monthBars}
              aria-label="Entradas e saídas por mês"
            >
              {monthlyHistory.map(({ label, income, expenses }) => (
                <li key={label}>
                  <div className={styles.pair} aria-hidden="true">
                    <span
                      data-landing-motion="bar"
                      style={{ height: `${income / 55}%` }}
                    />
                    <span
                      data-landing-motion="bar"
                      style={{ height: `${expenses / 55}%` }}
                    />
                  </div>
                  <p>{label}</p>
                  <span className="sr-only">
                    Entradas {reais.format(income)}. Saídas{" "}
                    {reais.format(expenses)}.
                  </span>
                </li>
              ))}
            </ul>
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
            <p>Acompanhe o patrimônio mês a mês e veja o avanço da reserva.</p>
          </div>
          <figure className={styles.chartPanel}>
            <figcaption>Evolução patrimonial</figcaption>
            <div className={styles.monthSummary}>
              <p>Patrimônio conhecido em junho</p>
              <strong>R$ 46.000</strong>
            </div>
            <div className={styles.pricePlot}>
              <span aria-hidden="true">R$ 60 mil</span>
              <span aria-hidden="true">R$ 30 mil</span>
              <span aria-hidden="true">R$ 0</span>
              <svg
                className={styles.priceArt}
                viewBox="0 0 480 144"
                preserveAspectRatio="none"
                role="img"
                aria-label="Janeiro 32 mil reais, fevereiro 51 mil, março 36 mil, abril 49 mil, maio 37 mil, junho 46 mil"
              >
                <defs>
                  <linearGradient
                    id="public-portfolio-area"
                    x1="0"
                    x2="0"
                    y1="0"
                    y2="1"
                  >
                    <stop stopColor="#91eacb" stopOpacity="0.36" />
                    <stop offset="1" stopColor="#91eacb" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                <path
                  stroke="#aac4e0"
                  strokeOpacity="0.22"
                  d="M0 18H480 M0 71H480 M0 124H480"
                />
                <g
                  className={styles.priceStroke}
                  data-chart-reveal
                  data-landing-motion="curve"
                >
                  <path
                    fill="url(#public-portfolio-area)"
                    d="M0 67 C34 67 62 34 96 34 S158 60 192 60 S254 37 288 37 S350 59 384 59 S446 43 480 43 V124H0Z"
                  />
                  <path
                    fill="none"
                    stroke="#99f3d3"
                    strokeWidth="2.5"
                    vectorEffect="non-scaling-stroke"
                    d="M0 67 C34 67 62 34 96 34 S158 60 192 60 S254 37 288 37 S350 59 384 59 S446 43 480 43"
                  />
                </g>
              </svg>
            </div>
            <p className={styles.priceAxis} aria-hidden="true">
              <span>Jan</span>
              <span>Fev</span>
              <span>Mar</span>
              <span>Abr</span>
              <span>Mai</span>
              <span>Jun</span>
            </p>
            <div className={styles.reserve}>
              <div>
                <p>Reserva de emergência</p>
                <strong>R$ 12.600</strong> de R$ 18.000
                <Link
                  href="/demonstracao#visita-financeira"
                  className={styles.reserveLink}
                >
                  Testar mês e reserva
                </Link>
              </div>
              <div>
                <p>70% da meta</p>
                <div className={styles.reserveTrack} aria-hidden="true">
                  <span />
                </div>
              </div>
            </div>
          </figure>
        </div>
      </article>

      <article
        className={`${styles.scene} ${styles.company}`}
        aria-labelledby="scene-company"
      >
        <div className={styles.companyFrame}>
          <p className={styles.kicker}>03 / Análise de empresas</p>
          <h3 id="scene-company">Olhe além da cotação.</h3>
          <div className={styles.analysisWindow}>
            <header className={styles.analysisHeader}>
              <div>
                <p>Análise individual</p>
                <h4>Empresa de exemplo</h4>
              </div>
              <span>Prévia</span>
            </header>
            <div className={styles.analysisGrid}>
              <section
                aria-labelledby="fundamentals-heading"
                className={styles.analysisFundamentals}
              >
                <h5 id="fundamentals-heading">Fundamentos anuais</h5>
                <div className={styles.fundamentals}>
                  {annualFundamentals.map(({ label, values }) => {
                    const maxValue = Math.max(...values);
                    return (
                      <section
                        key={label}
                        aria-label={label}
                        className={styles.metric}
                      >
                        <h6>{label}</h6>
                        <p>R$ {values[2]} mi em 2025</p>
                        <ul
                          aria-label={`${label} por ano`}
                          className={styles.metricBars}
                        >
                          {values.map((value, index) => (
                            <li key={annualLabels[index]}>
                              <div
                                aria-hidden="true"
                                data-landing-motion="bar"
                                data-motion-delay={
                                  index * 45 +
                                  (label === "Receita"
                                    ? 0
                                    : label === "Lucro líquido"
                                      ? 100
                                      : 170)
                                }
                                style={{
                                  height: `${(value / maxValue) * 84}%`,
                                }}
                              />
                              <span>{annualLabels[index]}</span>
                              <span className="sr-only">
                                : R$ {value} milhões
                              </span>
                            </li>
                          ))}
                        </ul>
                      </section>
                    );
                  })}
                </div>
                <details className={styles.explain}>
                  <summary>
                    Ver resultados anuais{" "}
                    <ChevronDown aria-hidden="true" size={16} />
                  </summary>
                  <div className={styles.annualTable}>
                    <table>
                      <caption className="sr-only">
                        Valores de exemplo em milhões de reais
                      </caption>
                      <thead>
                        <tr>
                          <th scope="col">R$ mi</th>
                          {annualLabels.map((year) => (
                            <th scope="col" key={year}>
                              {year}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {annualFundamentals.map(({ label, values }) => (
                          <tr key={label}>
                            <th scope="row">{label}</th>
                            {values.map((value, index) => (
                              <td key={annualLabels[index]}>{value}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
              </section>
              <section
                aria-labelledby="price-history-heading"
                className={styles.analysisPrice}
              >
                <h5 id="price-history-heading">Cotação histórica</h5>
                <p className={styles.quote}>R$ 30,11</p>
                <p className={styles.instrument}>
                  Histórico de preço de fechamento
                </p>
                <div className={styles.pricePlot}>
                  <span aria-hidden="true">R$ 32</span>
                  <span aria-hidden="true">R$ 28</span>
                  <span aria-hidden="true">R$ 24</span>
                  <svg
                    className={styles.priceArt}
                    viewBox="0 0 480 144"
                    preserveAspectRatio="none"
                    role="img"
                    aria-label="Linha ilustrativa de fechamentos entre janeiro e junho, em escala de 24 a 32 reais"
                  >
                    <defs>
                      <linearGradient
                        id="public-close-area"
                        x1="0"
                        x2="0"
                        y1="0"
                        y2="1"
                      >
                        <stop stopColor="#91eacb" stopOpacity="0.36" />
                        <stop
                          offset="1"
                          stopColor="#91eacb"
                          stopOpacity="0.02"
                        />
                      </linearGradient>
                    </defs>
                    <path
                      stroke="#aac4e0"
                      strokeOpacity="0.22"
                      d="M0 18H480 M0 71H480 M0 124H480"
                    />
                    <g
                      className={styles.priceStroke}
                      data-landing-motion="curve"
                      data-motion-delay="155"
                    >
                      <path
                        fill="url(#public-close-area)"
                        d="M0 98 C31 98 53 52 96 52 S144 82 192 82 S240 28 288 28 S336 70 384 70 S438 43 480 43 V144H0Z"
                      />
                      <path
                        fill="none"
                        stroke="#99f3d3"
                        strokeWidth="2.5"
                        vectorEffect="non-scaling-stroke"
                        d="M0 98 C31 98 53 52 96 52 S144 82 192 82 S240 28 288 28 S336 70 384 70 S438 43 480 43"
                      />
                    </g>
                  </svg>
                </div>
                <p className={styles.priceAxis} aria-hidden="true">
                  <span>Jan</span>
                  <span>Mar</span>
                  <span>Jun</span>
                </p>
              </section>
            </div>
          </div>
        </div>
      </article>
    </LandingChartMotion>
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
      </section>
      <LandingLearningSection />
      <section className={styles.cta} aria-labelledby="investlab-final-cta">
        <div className={styles.ctaFrame}>
          <h2 id="investlab-final-cta">Veja com seus próprios olhos.</h2>
          <Link
            href="/demonstracao#visita-financeira"
            className={styles.ctaLink}
          >
            Explorar sem cadastro <ArrowUpRight aria-hidden="true" size={18} />
          </Link>
        </div>
      </section>
      <div className={styles.invite}>
        <details>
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
      </div>
    </main>
  );
}

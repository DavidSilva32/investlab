import {
  ArrowRight,
  Building2,
  Clock3,
  Check,
  CircleHelp,
  Coins,
  FileSearch,
  Layers3,
  MapPinned,
  Network,
  PackageOpen,
  Percent,
  Scale,
  ShieldCheck,
  Wallet,
  Landmark as Bank,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import type { AssetClassLearningContent } from "@/lib/asset-class-learning";
import type { StrategyAssetClassId } from "@/lib/strategy-allocation";
import { FiiPropertyExplorer } from "./fii-property-explorer";
import { InteractiveLessonScene } from "./interactive-lesson-scene";

type Lesson = AssetClassLearningContent["courseLessons"][number];
type ExampleIconName =
  | "clock"
  | "bank"
  | "percent"
  | "scale"
  | "building"
  | "layers"
  | "file"
  | "trend"
  | "package";

type AssetClassLearningLessonProps = {
  selectedClass: StrategyAssetClassId;
  lessonIndex: number;
  lesson: Lesson;
};

const analysisRoadmaps: Record<
  StrategyAssetClassId,
  { title: string; detail: string }[]
> = {
  fiis: [
    {
      title: "Objetivo e estratégia",
      detail: "Compare seu prazo com a política do fundo.",
    },
    {
      title: "Carteira e operação",
      detail: "Veja imóveis ou ativos, locatários, contratos e vacância.",
    },
    {
      title: "Receitas e distribuições",
      detail: "Confira origem e histórico; DY passado não prevê o futuro.",
    },
    {
      title: "Custos e riscos",
      detail: "Leia taxas, concentração, liquidez e riscos nos informes.",
    },
  ],
  fixed_income: [
    {
      title: "Objetivo e prazo",
      detail: "Considere quando você pode precisar do dinheiro.",
    },
    {
      title: "Remuneração",
      detail: "Confira taxa, indexador e condições até o vencimento.",
    },
    {
      title: "Emissor e crédito",
      detail: "Identifique quem emite e a capacidade de pagamento.",
    },
    {
      title: "Liquidez e riscos",
      detail: "Verifique carência, resgate ou venda e proteções aplicáveis.",
    },
  ],
  brazilian_equities: [
    {
      title: "Negócio e objetivo",
      detail: "Entenda a empresa e relacione-a ao seu horizonte.",
    },
    {
      title: "Resultados",
      detail: "Compare receita e lucro em períodos equivalentes.",
    },
    {
      title: "Indicadores e contexto",
      detail: "Compare negócios parecidos e não use o P/L isoladamente.",
    },
    {
      title: "Preço e riscos",
      detail: "Separe preço observado de estimativas e reveja as premissas.",
    },
  ],
  international_etfs: [
    {
      title: "Objetivo e exposição",
      detail: "Identifique o mercado e a geografia do investimento.",
    },
    {
      title: "Índice e carteira",
      detail: "Confira a referência, os ativos e as regras de composição.",
    },
    {
      title: "Custos e moeda",
      detail:
        "Verifique despesas e como o câmbio pode afetar o valor em reais.",
    },
    {
      title: "Concentração e riscos",
      detail: "Avalie liquidez e riscos; diversificar não elimina perdas.",
    },
  ],
};

type VisualStep = { label: string; detail: string; icon: LucideIcon };

const lessonVisuals: Record<
  Exclude<StrategyAssetClassId, "fiis">,
  Record<number, { title: string; steps: VisualStep[] }>
> = {
  fixed_income: {
    2: {
      title: "Emissor e proteções também importam",
      steps: [
        { label: "Emissor", detail: "Quem deve pagar", icon: Building2 },
        { label: "Proteções", detail: "Regras e limites", icon: ShieldCheck },
        {
          label: "Crédito",
          detail: "Capacidade de pagamento",
          icon: FileSearch,
        },
      ],
    },
    3: {
      title: "Compare as condições lado a lado",
      steps: [
        { label: "Remuneração", detail: "Taxa e indexador", icon: Coins },
        { label: "Prazo", detail: "Quando vence", icon: Clock3 },
        { label: "Liquidez", detail: "Condições de resgate", icon: Wallet },
      ],
    },
  },
  brazilian_equities: {
    1: {
      title: "Veja os três números da padaria",
      steps: [
        {
          label: "Receita",
          detail:
            "R$ 1.000 em vendas: R$ 800 recebidos e R$ 200 a receber no mês seguinte.",
          icon: Coins,
        },
        { label: "Lucro", detail: "R$ 1.000 − R$ 700 = R$ 300", icon: Scale },
        { label: "Caixa", detail: "R$ 800 − R$ 700 = R$ 100", icon: Wallet },
      ],
    },
    2: {
      title: "Veja de onde vem o P/L",
      steps: [
        { label: "Preço", detail: "A ação custa R$ 20.", icon: Coins },
        {
          label: "Lucro por ação",
          detail: "R$ 2 nos últimos 12 meses.",
          icon: FileSearch,
        },
        {
          label: "P/L",
          detail:
            "R$ 20 ÷ R$ 2 = 10. O preço equivale a 10 vezes o lucro daquele período.",
          icon: Scale,
        },
      ],
    },
    3: {
      title: "Preço observado e estimativa são diferentes",
      steps: [
        {
          label: "Preço de mercado",
          detail: "Muda na negociação",
          icon: Coins,
        },
        { label: "Método", detail: "Usa dados e premissas", icon: FileSearch },
        { label: "Estimativa", detail: "Não é garantia", icon: CircleHelp },
      ],
    },
  },
  international_etfs: {
    1: {
      title: "Entenda a referência e a composição",
      steps: [
        {
          label: "Índice",
          detail: "Uma referência possível",
          icon: FileSearch,
        },
        { label: "Regras", detail: "Composição da carteira", icon: Scale },
        { label: "Ativos", detail: "O que existe no fundo", icon: Layers3 },
      ],
    },
    3: {
      title: "Duas cestas, riscos diferentes",
      steps: [
        {
          label: "Cesta A",
          detail: "Tem 20 empresas, mas todas são do setor de tecnologia.",
          icon: Layers3,
        },
        {
          label: "Cesta B",
          detail:
            "Também tem 20 empresas, distribuídas entre tecnologia, energia e saúde.",
          icon: Scale,
        },
        {
          label: "O que muda?",
          detail:
            "A cesta B depende menos de um único setor. Se a bolsa cair de forma generalizada, as duas podem perder valor.",
          icon: ShieldCheck,
        },
      ],
    },
  },
};

const visualClassName: Record<StrategyAssetClassId, string> = {
  fiis: "text-asset-class-fiis",
  fixed_income: "text-asset-class-fixed-income",
  brazilian_equities: "text-asset-class-brazilian-equities",
  international_etfs: "text-asset-class-international-etfs",
} as const;

const visualSoftClassName: Record<StrategyAssetClassId, string> = {
  fiis: "bg-asset-class-fiis/5",
  fixed_income: "bg-asset-class-fixed-income/10",
  brazilian_equities: "bg-asset-class-brazilian-equities/10",
  international_etfs: "bg-asset-class-international-etfs/10",
} as const;

const exampleIcons: Record<ExampleIconName, LucideIcon> = {
  clock: Clock3,
  bank: Bank,
  percent: Percent,
  scale: Scale,
  building: Building2,
  layers: Layers3,
  file: FileSearch,
  trend: TrendingUp,
  package: PackageOpen,
};

export function AssetClassLearningLesson({
  selectedClass,
  lessonIndex,
  lesson,
}: AssetClassLearningLessonProps) {
  const isFii = selectedClass === "fiis";
  const className = {
    fiis: "Fundos imobiliários (FIIs)",
    fixed_income: "Renda fixa",
    brazilian_equities: "Ações e BDRs",
    international_etfs: "ETFs internacionais",
  }[selectedClass];
  const analysisRoadmap = lessonIndex === 3 && (
    <section
      aria-label={`Roteiro de análise: ${className}`}
      className="rounded-2xl border border-border/70 bg-card p-4 sm:p-5"
    >
      <h4 className="text-sm font-semibold">Roteiro de análise</h4>
      <ol className="mt-3 grid gap-2 sm:grid-cols-2">
        {analysisRoadmaps[selectedClass].map(({ title, detail }, index) => (
          <li
            key={title}
            className="flex items-start gap-3 rounded-lg bg-muted/50 p-3"
          >
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold text-foreground">
              {index + 1}
            </span>
            <span>
              <span className="block text-sm font-medium">{title}</span>
              <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                {detail}
              </span>
            </span>
          </li>
        ))}
      </ol>
      {selectedClass === "fiis" && (
        <div className="mt-3 rounded-lg border border-asset-class-fiis/20 bg-asset-class-fiis/5 p-3">
          <h5 className="text-sm font-semibold">Rendimento passado (DY)</h5>
          <p className="mt-1 text-sm">
            O fundo pagou R$ 8 por cota nos últimos 12 meses. Ao preço de R$
            100, isso representa <strong>8%</strong>.
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Se o preço cair para R$ 80, os mesmos R$ 8 passam a representar
            <strong> 10%</strong>. O fundo não pagou mais, e o próximo
            rendimento pode ser diferente.
          </p>
        </div>
      )}
    </section>
  );
  const isFiiTypes = isFii && lessonIndex === 1;
  const lessonExamples = isFiiTypes
    ? lesson.examples?.slice(2)
    : lesson.examples;
  const examplesSection = lessonExamples && (
    <section
      aria-label={`Exemplos: ${className}`}
      className="rounded-2xl border border-border/60 bg-card p-4 sm:p-5"
    >
      <div className="flex items-center gap-2">
        <Network
          aria-hidden="true"
          className={`size-4 ${visualClassName[selectedClass]}`}
        />
        <h4 className="text-sm font-semibold">
          {selectedClass === "fixed_income" && lessonIndex === 1
            ? "Três pontos para conferir na oferta"
            : "Na prática"}
        </h4>
      </div>
      <ul
        className={`mt-3 grid items-stretch gap-2 ${
          selectedClass === "fixed_income" && lessonIndex === 1
            ? "sm:grid-cols-3 sm:gap-x-8"
            : "sm:grid-cols-2 xl:grid-cols-3"
        }`}
      >
        {lessonExamples.map((example, exampleIndex) => {
          const Icon = example.icon
            ? exampleIcons[example.icon]
            : exampleIcons.package;
          return (
            <li
              key={example.title}
              className={`flex min-w-0 items-stretch gap-2 ${selectedClass === "fixed_income" && lessonIndex === 1 ? "relative flex-col sm:flex-row sm:items-center" : ""}`}
            >
              <article
                className={`relative flex min-w-0 flex-1 gap-3 overflow-hidden rounded-xl border border-border/60 bg-muted/20 p-3 transition-colors ${visualSoftClassName[selectedClass]} sm:p-4`}
              >
                <span
                  className={`grid size-9 shrink-0 place-items-center rounded-lg bg-background ${visualClassName[selectedClass]}`}
                >
                  <Icon aria-hidden="true" className="size-4" />
                </span>
                <div className="min-w-0">
                  <h5 className="text-sm font-semibold">{example.title}</h5>
                  <p className="mt-1 text-sm leading-5 text-muted-foreground">
                    {example.description}
                  </p>
                </div>
              </article>
              {selectedClass === "fixed_income" &&
                lessonIndex === 1 &&
                exampleIndex < lessonExamples.length - 1 && (
                  <ArrowRight
                    aria-hidden="true"
                    className="mx-auto size-4 rotate-90 text-asset-class-fixed-income sm:absolute sm:right-[-1.5rem] sm:top-1/2 sm:mx-0 sm:-translate-y-1/2 sm:rotate-0"
                  />
                )}
            </li>
          );
        })}
      </ul>
    </section>
  );

  if (selectedClass === "international_etfs" && lessonIndex === 2) {
    return (
      <section
        aria-label="Exemplo: de dólares para reais"
        className="rounded-2xl border border-border/60 bg-card p-4 sm:p-5"
      >
        <div className="flex items-center gap-2">
          <Coins
            aria-hidden="true"
            className="size-4 text-asset-class-international-etfs"
          />
          <h4 className="text-sm font-semibold">Antes e depois da conversão</h4>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <div className="rounded-xl bg-muted/50 p-3">
            <p className="text-sm text-muted-foreground">Antes</p>
            <p className="mt-1 text-sm">US$ 100 × R$ 5,00</p>
            <p className="mt-1 font-semibold tabular-nums">R$ 500</p>
          </div>
          <div className="rounded-xl border border-asset-class-international-etfs/25 bg-asset-class-international-etfs/10 p-3">
            <p className="text-sm text-muted-foreground">Agora</p>
            <p className="mt-1 text-sm">US$ 110 × R$ 4,50</p>
            <p className="mt-1 font-semibold tabular-nums">R$ 495</p>
          </div>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          Exemplo simplificado, sem custos nem proteção contra a variação da
          moeda. As regras do fundo podem mudar o resultado.
        </p>
      </section>
    );
  }

  if (!isFii) {
    const visual = lessonVisuals[selectedClass][lessonIndex];

    if (visual)
      return (
        <div className="mt-1 space-y-4">
          <InteractiveLessonScene
            key={`${selectedClass}-${lessonIndex}`}
            assetClass={selectedClass}
            title={visual.title}
            steps={visual.steps}
          />
          {examplesSection}
          {analysisRoadmap}
        </div>
      );
  }

  return (
    <div className="mt-1 space-y-4">
      {isFiiTypes && (
        <section
          aria-label="Duas formas de receber"
          className="grid gap-2 sm:grid-cols-2"
        >
          {[
            {
              Icon: Building2,
              title: "Imóveis de renda (tijolo)",
              from: "Empresa aluga o galpão",
              to: "O fundo recebe aluguel",
            },
            {
              Icon: FileSearch,
              title: "Títulos imobiliários (papel)",
              from: "Empresa paga uma dívida",
              to: "O fundo recebe esse pagamento",
            },
          ].map(({ Icon, title, from, to }) => (
            <div
              key={title}
              className="rounded-xl border border-asset-class-fiis/25 bg-asset-class-fiis/5 p-3 sm:p-4"
            >
              <Icon
                aria-hidden="true"
                className="mb-2 size-5 text-asset-class-fiis"
              />
              <h4 className="text-sm font-semibold">{title}</h4>
              <p className="mt-2 text-sm text-muted-foreground">{from}</p>
              <p className="mt-1 flex items-start gap-1.5 text-sm font-medium">
                <ArrowRight
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0"
                />
                {to}
              </p>
            </div>
          ))}
        </section>
      )}

      {lesson.visuals && <FiiPropertyExplorer examples={lesson.visuals} />}

      {isFii && lessonIndex === 2 && (
        <section
          aria-label="Exemplo de vacância física em 10 salas de mesma área"
          className="grid gap-4 rounded-2xl border border-border/60 bg-gradient-to-br from-muted/50 via-card to-card p-4 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] sm:p-5"
        >
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold">
              <MapPinned
                aria-hidden="true"
                className="size-4 text-asset-class-fiis"
              />
              Imagine um prédio com 10 salas de mesma área
            </div>
            <div
              role="img"
              aria-label="Dez salas de mesma área: oito ocupadas e duas vazias, exemplo de 20 por cento da área com vacância física"
              className="mt-4 grid grid-cols-5 gap-2"
            >
              {Array.from({ length: 10 }, (_, index) => {
                const empty = index >= 8;
                return (
                  <span
                    key={index}
                    className={`flex aspect-[1.25/1] items-center justify-center rounded-lg border ${
                      empty
                        ? "border-status-warning/35 bg-status-warning/10 text-status-warning"
                        : "border-asset-class-fiis/30 bg-asset-class-fiis/10 text-asset-class-fiis"
                    }`}
                  >
                    {empty ? (
                      <CircleHelp aria-hidden="true" className="size-4" />
                    ) : (
                      <Check aria-hidden="true" className="size-4" />
                    )}
                  </span>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="size-2.5 rounded-sm bg-asset-class-fiis"
                />
                8 ocupadas
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="size-2.5 rounded-sm bg-status-warning"
                />
                2 vazias
              </span>
            </div>
          </div>
          <div className="flex flex-col justify-center gap-3">
            <div className="rounded-xl bg-asset-class-fiis/5 p-3">
              <h5 className="text-sm font-semibold">Vacância física</h5>
              <p className="mt-1 text-sm text-muted-foreground">
                Área sem locatário. Como as salas têm a mesma área, 2 de 10
                vazias representam 20% da área.
              </p>
            </div>
            <div className="rounded-xl bg-muted/70 p-3">
              <h5 className="text-sm font-semibold">Vacância financeira</h5>
              <p className="mt-1 text-sm text-muted-foreground">
                Se as duas salas renderiam R$ 4 mil de um total possível de R$
                10 mil, são <strong>40% do aluguel possível</strong> sem entrar.
                Neste exemplo: 20% da área, 40% do aluguel.
              </p>
            </div>
          </div>
        </section>
      )}

      {isFii && lessonIndex === 3 && (
        <section
          aria-label="Dois meses de rendimentos de um FII fictício"
          className="rounded-2xl border border-asset-class-fiis/25 bg-asset-class-fiis/5 p-4"
        >
          <h4 className="text-sm font-semibold">
            O que fez o rendimento subir?
          </h4>
          <dl className="mt-3 grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl bg-background p-3">
              <dt className="text-sm font-medium">Abril</dt>
              <dd className="mt-1 text-sm text-muted-foreground">
                R$ 0,70 por cota, dos aluguéis.
              </dd>
            </div>
            <div className="rounded-xl bg-background p-3">
              <dt className="text-sm font-medium">Maio</dt>
              <dd className="mt-1 text-sm text-muted-foreground">
                R$ 1,10 por cota: R$ 0,70 dos aluguéis e R$ 0,40 do lucro da
                venda de um imóvel.
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-sm">
            A venda foi pontual. Nem esse extra nem o valor dos aluguéis são
            garantidos no próximo mês.
          </p>
        </section>
      )}

      {examplesSection}

      {analysisRoadmap}
    </div>
  );
}

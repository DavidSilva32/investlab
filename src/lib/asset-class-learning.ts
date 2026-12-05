import {
  strategyAssetClasses,
  type StrategyAssetClassId,
} from "@/lib/strategy-allocation";

export type AssetClassLearningOption = {
  text: string;
  explanation: string;
};

export type AssetClassLearningQuestion = {
  question: string;
  options: AssetClassLearningOption[];
  correctOptionIndex: number;
};

export type AssetClassLearningVisual = {
  title: string;
  description: string;
  imageSrc: string;
  imageAlt: string;
};

export type AssetClassLearningExampleIcon =
  | "clock"
  | "bank"
  | "percent"
  | "scale"
  | "building"
  | "layers"
  | "file"
  | "trend"
  | "package";

type AssetClassLearningContentBase = {
  imageSrc: string;
  thumbnailSrc: string;
  description: string;
  courseLessons: {
    title: string;
    content: string;
    examples?: {
      title: string;
      description: string;
      icon?: AssetClassLearningExampleIcon;
    }[];
    question: AssetClassLearningQuestion;
    visuals?: AssetClassLearningVisual[];
  }[];
  assessment: AssetClassLearningQuestion[];
  sources: {
    label: string;
    href: string;
  }[];
};

export type AssetClassLearningContent =
  | (AssetClassLearningContentBase & {
      availability: "available";
      videoSrc: string;
      videoCaptionsSrc: string;
      videoSummary: readonly string[];
    })
  | (AssetClassLearningContentBase & {
      availability: "coming-soon";
      videoSrc?: never;
    });

export const assetClassLearningCourseVersion = 2;

function question(
  title: string,
  answers: [string, string, string, string],
  explanations: [string, string, string, string],
): AssetClassLearningQuestion {
  return {
    question: title,
    options: answers.map((text, index) => ({
      text,
      explanation: explanations[index],
    })),
    correctOptionIndex: 0,
  };
}

const fiiQuestion = question(
  "O que você passa a ter ao comprar uma cota de um FII?",
  [
    "Uma parte do fundo imobiliário.",
    "Um imóvel escolhido no fundo.",
    "Um aluguel definido em contrato.",
    "Um empréstimo direto ao inquilino.",
  ],
  [
    "Isso. A cota dá participação no fundo.",
    "O imóvel pertence ao fundo, não diretamente a quem tem uma cota.",
    "O fundo pode distribuir resultados, mas não promete aluguel fixo a cada cotista.",
    "O inquilino é cliente do fundo, não de cada cotista.",
  ],
);

export const assetClassLearningContent: Record<
  StrategyAssetClassId,
  AssetClassLearningContent
> = {
  fiis: {
    imageSrc: "/images/asset-classes/fiis.webp",
    thumbnailSrc: "/images/asset-classes/fiis.webp",
    description:
      "Entenda como funcionam os FIIs, o que observar nos imóveis e nos rendimentos e como comparar informações.",
    courseLessons: [
      {
        title: "O que é um fundo imobiliário?",
        content:
          "Um FII reúne investidores em um fundo com regras próprias. Ao comprar cotas, você passa a ter uma participação proporcional no fundo e nos resultados dele.",
        question: fiiQuestion,
      },
      {
        title: "De onde vem o dinheiro de um FII?",
        content:
          "Um fundo pode receber aluguéis de imóveis, pagamentos de dívidas ligadas a imóveis ou combinar formas de investir. A política de investimentos diz em que o fundo pode aplicar.",
        examples: [
          {
            title: "Imóveis de renda (tijolo)",
            icon: "building",
            description:
              "Exemplo: empresas pagam aluguel para usar os galpões do fundo.",
          },
          {
            title: "Títulos imobiliários (papel)",
            icon: "file",
            description:
              "Exemplo: o fundo recebe pagamentos de uma dívida ligada a um projeto imobiliário.",
          },
          {
            title: "Fundos de fundos",
            icon: "layers",
            description:
              "Compra cotas de outros fundos imobiliários. Olhe também em que esses fundos investem.",
          },
          {
            title: "Desenvolvimento",
            icon: "trend",
            description:
              "Participa de obras para vender ou alugar o imóvel depois.",
          },
          {
            title: "Híbridos",
            icon: "layers",
            description:
              "Pode juntar imóveis e dívidas ligadas ao setor na mesma carteira.",
          },
        ],
        visuals: [
          {
            title: "Shoppings",
            description:
              "Receitas podem vir de aluguéis e de outras cobranças previstas nos contratos.",
            imageSrc: "/images/learning/fiis/shopping-center.webp",
            imageAlt:
              "Átrio amplo de um shopping center com lojas e claraboia.",
          },
          {
            title: "Galpões logísticos",
            description:
              "Empresas podem alugar espaços para armazenar e distribuir produtos.",
            imageSrc: "/images/learning/fiis/logistics-warehouse.webp",
            imageAlt:
              "Interior de um galpão logístico com prateleiras de armazenagem.",
          },
          {
            title: "Imóveis residenciais",
            description:
              "O portfólio pode incluir residências para locação, conforme a estratégia do fundo.",
            imageSrc: "/images/learning/fiis/residential-building.webp",
            imageAlt:
              "Edifício residencial de médio porte em uma rua arborizada.",
          },
        ],
        question: question(
          "Quando um galpão fica vazio, qual fundo depende mais de encontrar um novo inquilino?",
          [
            "O que recebe aluguel do galpão.",
            "O que recebe juros de outra obra.",
            "O que não possui aquele imóvel.",
            "O que só tem cotas de outro setor.",
          ],
          [
            "Isso. Sem inquilino, o aluguel do galpão pode parar de entrar.",
            "O pagamento desse crédito depende da dívida da obra nesse exemplo.",
            "Sem exposição àquele imóvel, o fundo não depende diretamente de encontrar seu inquilino.",
            "As cotas de outro setor não dependem diretamente do aluguel desse galpão.",
          ],
        ),
      },
      {
        title: "Vacância mostra espaços sem locação",
        content:
          "Vacância mostra o que está sem aluguel. Ela pode medir a área vazia ou o aluguel que deixa de entrar. Esses números nem sempre são iguais.",
        examples: [
          {
            title: "Concentração",
            icon: "scale",
            description:
              "Dez imóveis podem estar na mesma região ou depender de poucos inquilinos. Veja onde estão e de quem vêm as receitas.",
          },
        ],
        question: question(
          "Um prédio tem 10 salas do mesmo tamanho. Três estão vazias e valem metade do aluguel que o prédio poderia receber. Qual é a vacância física e qual é a financeira?",
          [
            "30% da área e 50% do aluguel.",
            "50% da área e 30% do aluguel.",
            "30% da área e 30% do aluguel.",
            "50% da área e 50% do aluguel.",
          ],
          [
            "Isso! Três salas são 30% da área. Elas representam metade do aluguel possível: 50%.",
            "As medidas ficaram invertidas: conte as salas para a área e use o valor para o aluguel.",
            "A área está certa. Mas as salas vazias representam metade do aluguel, e não 30%.",
            "O aluguel está certo. Mas três de dez salas representam 30% da área, e não 50%.",
          ],
        ),
      },
      {
        title: "Rendimentos, patrimônio e preço pedem contexto",
        content:
          "Distribuições podem ser recorrentes, mas variam. O patrimônio líquido é uma estimativa do valor dos ativos menos as obrigações; dividido pelas cotas, forma o valor patrimonial por cota. Comparar esse valor com o preço de mercado pode ajudar a abrir perguntas, mas diferença para baixo não significa automaticamente que a cota está barata. Veja também a origem das receitas e o histórico de distribuições.",
        examples: [
          {
            title: "Valor patrimonial por cota",
            icon: "scale",
            description:
              "É uma referência baseada nos registros e avaliações do fundo. O preço negociado pode ficar acima ou abaixo dela por vários motivos.",
          },
          {
            title: "Rendimento passado",
            icon: "percent",
            description:
              "Ajuda a contar o que foi distribuído em um período. Não promete o mesmo pagamento nos próximos meses.",
          },
        ],
        question: question(
          "O relatório mostra valor patrimonial de R$ 100 por cota, mas ela negocia a R$ 90. O que os números dizem, sem tirar outras conclusões?",
          [
            "O preço está abaixo do valor patrimonial.",
            "O preço está acima do valor patrimonial.",
            "O aluguel está abaixo do valor previsto.",
            "O rendimento está acima do valor previsto.",
          ],
          [
            "Isso. É uma comparação de valores; não é sinal automático de compra.",
            "R$ 90 é menor que R$ 100.",
            "Os números são da cota, não dos aluguéis.",
            "Os números não informam rendimento distribuído.",
          ],
        ),
      },
    ],
    assessment: [
      question(
        "Um FII compra CRIs, títulos ligados a dívidas imobiliárias. O que ele espera receber?",
        [
          "Os pagamentos previstos nessas dívidas.",
          "Aluguéis pagos por lojistas.",
          "Dividendos de construtoras.",
          "Taxas de gestão de imóveis.",
        ],
        [
          "Isso. Quem deve faz os pagamentos previstos nos créditos.",
          "Aluguel vem de quem usa um imóvel, não de quem paga o título de crédito.",
          "O CRI não dá participação em uma construtora.",
          "A taxa de gestão remunera um serviço; não é o pagamento do crédito.",
        ],
      ),
      question(
        "O fundo A tem quatro galpões alugados à mesma empresa. O B tem quatro galpões com quatro empresas. Qual a diferença?",
        [
          "O fundo B divide a receita entre mais inquilinos.",
          "O fundo A divide a receita entre mais inquilinos.",
          "Os dois têm a mesma concentração por inquilino.",
          "O fundo B tem menos imóveis gerando aluguel.",
        ],
        [
          "Isso. Nesse exemplo o B recebe aluguel de quatro empresas, em vez de depender de uma.",
          "O A depende de uma única empresa nesse exemplo.",
          "O número de imóveis é igual, mas o número de inquilinos não.",
          "Os dois têm quatro imóveis alugados. O que muda são os inquilinos.",
        ],
      ),
      question(
        "Em um fundo, duas de dez salas de mesmo tamanho estão vazias. Qual é a vacância física?",
        ["20% da área.", "80% da área.", "10% da área.", "2% da área."],
        [
          "Isso. São duas de dez partes iguais: 2 ÷ 10 = 20%.",
          "80% é a parte ocupada, não a vazia.",
          "10% seria uma das dez salas, não duas.",
          "2 é o número de salas vazias. Divida por 10 para achar a proporção.",
        ],
      ),
      question(
        "O maior contrato de aluguel vence em três meses. Qual cláusula ajuda a saber se o inquilino pode ficar?",
        [
          "As condições de renovação.",
          "A regra de reajuste anual.",
          "O prazo para pagar o aluguel.",
          "A divisão dos custos de reforma.",
        ],
        [
          "Isso. A renovação explica em que condições o contrato pode continuar.",
          "O reajuste trata do valor cobrado, não de prorrogar o contrato.",
          "A data de pagamento trata dos aluguéis do contrato vigente.",
          "Os custos de reforma tratam de despesas, não da continuidade do contrato.",
        ],
      ),
      question(
        "Uma cota está abaixo do valor patrimonial por cota. Que dado ajuda a avaliar se esse valor patrimonial ainda retrata os imóveis?",
        [
          "A data e os critérios das avaliações.",
          "A data e o valor do último rendimento.",
          "A data e o volume da última negociação.",
          "A data e o preço do último aluguel.",
        ],
        [
          "Isso. Avaliações e suas datas ajudam a entender de onde veio o valor registrado.",
          "O rendimento é uma distribuição, não a avaliação dos imóveis.",
          "O volume mede a negociação da cota, não o valor registrado dos imóveis.",
          "O aluguel é parte da receita; não substitui a avaliação da carteira.",
        ],
      ),
      question(
        "Um relatório diz que o fundo investe em shoppings e galpões. O que ele está descrevendo?",
        [
          "Os tipos de imóveis que formam a carteira.",
          "O prazo dos contratos vigentes.",
          "O orçamento de reformas futuras.",
          "A proporção de imóveis desocupados.",
        ],
        [
          "Isso. Shoppings e galpões são tipos de imóvel presentes na estratégia.",
          "Para ver a duração, procure as datas dos contratos.",
          "A frase não fala do custo de reformas.",
          "A proporção desocupada é informação de vacância, não o tipo do imóvel.",
        ],
      ),
      question(
        "Um inquilino paga 60% da receita de aluguel de um fundo. Qual pergunta investiga o risco criado por essa dependência?",
        [
          "Quanto da receita sumiria se ele saísse?",
          "Quanto custou cada imóvel?",
          "Quantas cotas o fundo vendeu no primeiro dia?",
          "Quanto o fundo recebeu na sua última emissão?",
        ],
        [
          "Isso. A saída desse cliente pode retirar uma parte importante da receita de aluguéis.",
          "O preço pago pela compra não mede a perda de receita com a saída do cliente.",
          "O número de cotas vendidas não diz de quem vem o aluguel.",
          "Emissão capta recursos; não mede a dependência daquele aluguel.",
        ],
      ),
      question(
        "O FII pagou R$ 0,80 por cota por mês no último semestre. O que esse histórico confirma?",
        [
          "Os valores de fato distribuídos no semestre.",
          "Quanto será distribuído no mês que vem.",
          "Quanto cada inquilino pagou de aluguel.",
          "O preço médio da cota nesse período.",
        ],
        [
          "Isso. O histórico mostra pagamentos que já ocorreram, não o próximo.",
          "O próximo rendimento pode mudar.",
          "A distribuição por cota não mostra o aluguel de cada imóvel.",
          "O preço da cota é diferente do rendimento distribuído.",
        ],
      ),
      question(
        "O que mostra se dois fundos dependem das mesmas regiões e inquilinos?",
        [
          "O endereço dos imóveis e a origem dos aluguéis.",
          "O preço das cotas e o valor dos rendimentos pagos.",
          "O total de cotistas e o valor negociado na bolsa.",
          "A data de criação e o tamanho de cada fundo.",
        ],
        [
          "Isso. Endereços e fontes de receita revelam onde estão os imóveis e quem paga.",
          "Preço e rendimento não identificam regiões nem clientes.",
          "Esses números falam de investidores e negociação, não da receita dos imóveis.",
          "Idade e tamanho não mostram os endereços nem de quem vem o aluguel.",
        ],
      ),
      question(
        "O patrimônio total do fundo A é maior que o do B. O que esse dado permite afirmar sozinho?",
        [
          "O patrimônio total do A é maior.",
          "O rendimento por cota do A é maior.",
          "O preço por cota do A é maior.",
          "A ocupação dos imóveis do A é maior.",
        ],
        [
          "Isso. Essa informação mede tamanho total, não qualidade ou rendimento.",
          "Rendimento por cota depende de outras informações.",
          "O preço depende, entre outros fatores, de quantas cotas existem e do mercado.",
          "Para comparar ocupação, olhe os dados de vacância.",
        ],
      ),
    ],
    sources: [
      {
        label: "Portal do Investidor: Fundos imobiliários",
        href: "https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/fundos-de-investimentos-imobiliarios-fii",
      },
      {
        label: "Portal do Investidor: Ativos em que os FII investem",
        href: "https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/fundos-de-investimentos-imobiliarios-fii/politica-de-investimentos-ativos-em-que-os-fii-investem",
      },
      {
        label: "Portal do Investidor: Como negociar cotas de FII",
        href: "https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/fundos-de-investimentos-imobiliarios-fii/como-negociar",
      },
    ],
    availability: "available",
    videoSrc: "/videos/fiis.mp4",
    videoCaptionsSrc: "/videos/fiis.pt-BR.vtt",
    videoSummary: [
      "Ao comprar uma cota, você participa do fundo, não compra um pedaço de um imóvel específico.",
      "Há fundos que investem em imóveis e outros que investem em títulos ligados ao setor. O preço das cotas e os pagamentos podem variar.",
    ],
  },
  brazilian_equities: {
    imageSrc: "/images/asset-classes/brazilian-equities.webp",
    thumbnailSrc: "/images/asset-classes/brazilian-equities.webp",
    description:
      "Aprenda o básico sobre ações, resultados das empresas e indicadores usados para estudá-las.",
    courseLessons: [
      {
        title: "O que significa comprar uma ação?",
        content:
          "Uma ação representa uma pequena participação em uma empresa. A quantidade e a classe das ações determinam direitos específicos; algumas dão voto em assembleias. No Brasil, também existem BDRs: certificados negociados aqui que representam valores mobiliários emitidos no exterior. Não são a mesma coisa que comprar diretamente a ação estrangeira.",
        examples: [
          {
            title: "Ação",
            icon: "building",
            description:
              "É como ter uma pequena parte de um negócio: você participa dos riscos e pode se beneficiar se a empresa e o mercado forem bem.",
          },
          {
            title: "BDR",
            icon: "file",
            description:
              "É um certificado negociado no Brasil que representa um ativo emitido fora do país. Confira qual ativo e quais condições ele representa.",
          },
          {
            title: "Como pode vir o resultado",
            icon: "trend",
            description:
              "A pessoa pode receber valores distribuídos pela empresa ou ter ganho se vender por mais do que pagou. Nenhum dos dois é garantido.",
          },
        ],
        question: question(
          "O que você passa a ter ao comprar uma ação?",
          [
            "Uma parte do negócio da empresa.",
            "Um crédito contra a empresa.",
            "Uma cota de um fundo de ações.",
            "Uma opção para comprar ações mais adiante.",
          ],
          [
            "Isso. Uma ação representa participação na empresa. Os direitos dependem da classe da ação.",
            "Um crédito dá direito a receber uma dívida. A ação dá participação na empresa.",
            "A cota representa uma parte de um fundo, não a compra direta de uma ação.",
            "Nesta compra, você já adquiriu a ação, em vez de comprar só um direito de adquiri-la depois.",
          ],
        ),
      },
      {
        title: "A empresa vendeu. Quanto deu de lucro?",
        content:
          "Uma venda a prazo pode entrar na receita antes de virar dinheiro. Se a loja já entregou o produto e o pagamento ainda vai vencer, o valor fica a receber. O lucro desconta os gastos da venda; o caixa só conta o dinheiro que entrou ou saiu.",
        examples: [
          {
            title: "Uma padaria",
            icon: "building",
            description:
              "A padaria entregou R$ 1.000 em encomendas: recebeu R$ 800 na hora e combinou receber R$ 200 no mês seguinte. Pagou R$ 700 pelos gastos dessas vendas. Lucro: R$ 300. Sobra no caixa: R$ 100. Quando receber os R$ 200, o caixa sobe, mas não é uma nova venda.",
          },
          {
            title: "Demanda recorrente",
            icon: "trend",
            description:
              "Clientes podem voltar toda semana, mas ter vendas frequentes não torna a empresa imune a crises nem garante lucro.",
          },
        ],
        question: question(
          "Uma loja entregou R$ 1.250 em mercadorias. Recebeu R$ 1.100 na hora e vai receber os R$ 150 restantes no mês seguinte, no prazo combinado. Pagou R$ 1.000 em custos e despesas dessa venda. Sem perda esperada, qual foi o lucro?",
          ["R$ 250", "R$ 100", "R$ 1.100", "R$ 1.250"],
          [
            "Isso! R$ 1.250 de vendas menos R$ 1.000 de custos e despesas dá R$ 250 de lucro. Os R$ 150 ainda estão a receber; sobram R$ 100 no caixa agora.",
            "R$ 100 é o que entrou menos o que saiu do caixa. Para o lucro, conte também os R$ 150 da venda que ainda estão a receber.",
            "R$ 1.100 é quanto a loja recebeu. Para achar o lucro, comece pelas vendas e tire os custos e despesas.",
            "R$ 1.250 é a receita das vendas. Ainda falta tirar R$ 1.000 em custos e despesas.",
          ],
        ),
      },
      {
        title: "Quanto o preço representa do lucro?",
        content:
          "P/L significa preço sobre lucro. Ele compara o preço de uma ação com o lucro por ação dos últimos 12 meses. Não diz quando você recuperaria o dinheiro. Se a empresa não teve lucro, não use o P/L para dizer que a ação está barata.",
        question: question(
          "Uma ação custa R$ 36 e o lucro por ação nos últimos 12 meses foi de R$ 3. Qual é o P/L?",
          ["12 vezes", "3 vezes", "33 vezes", "108 vezes"],
          [
            "Isso! Divida o preço pelo lucro por ação: R$ 36 ÷ R$ 3 = 12.",
            "R$ 3 é o lucro por ação. O P/L é quantas vezes esse valor cabe no preço.",
            "R$ 33 é a diferença entre os valores. Para saber quantas vezes um cabe no outro, use a divisão.",
            "108 sai da multiplicação. Para calcular o P/L, divida o preço pelo lucro por ação.",
          ],
        ),
      },
      {
        title: "Preço e valor não são a mesma coisa",
        content:
          "Uma análise pode comparar preço com fundamentos e estimativas, mas depende de dados confiáveis e hipóteses. Métodos como Graham são referências de estudo, não garantias nem ordens de compra.",
        question: question(
          "O que é um preço teto calculado por uma fórmula?",
          [
            "Uma estimativa que depende dos dados e das hipóteses.",
            "Um limite de negociação definido pela bolsa.",
            "O maior preço que a ação já atingiu no mercado.",
            "Uma previsão de onde o preço ficará depois de uma queda.",
          ],
          [
            "Isso. Se os dados, as hipóteses ou a fórmula mudarem, a estimativa pode mudar. Ela não promete retorno.",
            "Nenhuma regra de negociação da bolsa fixa essa estimativa.",
            "O maior preço já registrado é um dado histórico, não uma estimativa obtida por uma fórmula.",
            "Estimar um valor não permite prever se ou quando a cotação chegará a ele.",
          ],
        ),
      },
    ],
    assessment: [
      question(
        "Uma pessoa comprou ações de uma empresa na bolsa. Qual é a relação dela com a empresa?",
        [
          "Ela tem uma parte da empresa.",
          "Ela emprestou dinheiro à empresa.",
          "Ela tem cotas de um fundo de ações.",
          "Ela pode comprar ações mais adiante.",
        ],
        [
          "Isso. A ação representa uma parte da empresa, com direitos que dependem da classe.",
          "Quem empresta dinheiro vira credor. Quem compra ações vira acionista.",
          "Cotas dão participação em um fundo; ações dão participação na empresa.",
          "Um direito de compra pode valer para uma operação futura. Neste caso, ela já comprou as ações.",
        ],
      ),
      question(
        "Uma empresa vendeu mais, mas lucrou menos. O que ajuda a explicar essa diferença?",
        [
          "Comparar os custos e as despesas entre períodos equivalentes.",
          "Comparar o saldo em caixa antes e depois das vendas.",
          "Ver em quais dias a ação teve maior volume negociado.",
          "Ver quanto foi pago em dividendos após o balanço.",
        ],
        [
          "Isso. Custos e despesas podem crescer mais que as vendas e reduzir o lucro.",
          "Caixa registra entradas e saídas. O saldo não mostra quais custos e despesas reduziram o lucro.",
          "Volume mostra quantas ações foram negociadas; não explica a diferença entre vendas e lucro.",
          "Dividendos são distribuição de resultados, não um custo das vendas do período.",
        ],
      ),
      question(
        "Duas empresas têm P/L diferentes. Como fazer uma comparação mais justa?",
        [
          "Conferir setor, período e como foi medido o lucro por ação.",
          "Usar a mesma data de cotação, ainda que os lucros cubram períodos diferentes.",
          "Comparar empresas de tamanho parecido, sem olhar o setor.",
          "Escolher o menor P/L se os dividendos forem parecidos.",
        ],
        [
          "Isso. O P/L relaciona preço e lucro por ação. Setor, período e origem do lucro ajudam a interpretar a diferença.",
          "Usar preços da mesma data não corrige a diferença entre os períodos de lucro.",
          "Empresas do mesmo tamanho podem ter negócios e riscos bem diferentes.",
          "Dividendos parecidos não tornam o menor P/L mais atraente por si só.",
        ],
      ),
      question(
        "O lucro anual subiu. Antes de dizer que a empresa melhorou, o que vale conferir?",
        [
          "Se o aumento veio do negócio ou de um ganho pontual.",
          "Se a ação subiu mais que a média da bolsa.",
          "Se o lucro mais recente já foi convertido em dividendos.",
          "Se o saldo em caixa ficou acima do valor do ano anterior.",
        ],
        [
          "Isso. A venda de um imóvel, por exemplo, pode aumentar o lucro de um ano sem melhorar a operação do dia a dia.",
          "A cotação reflete expectativas do mercado. Ela não explica de onde veio o lucro.",
          "A distribuição de dividendos não explica como o lucro aumentou.",
          "O saldo em caixa pode mudar por outros motivos, como um empréstimo. Ele não explica, sozinho, de onde veio o lucro.",
        ],
      ),
      question(
        "Uma fórmula deu um preço teto abaixo da cotação atual. O que fazer com essa informação?",
        [
          "Rever os dados, as hipóteses e os riscos do negócio.",
          "Usar a diferença para estimar quanto a ação cairá.",
          "Ajustar as hipóteses até o resultado bater com o preço da bolsa.",
          "Trocar a cotação atual pela média do ano na comparação.",
        ],
        [
          "Isso. O valor depende do método e das hipóteses. É uma referência para estudar, não uma ordem de compra ou venda.",
          "A diferença não prevê o preço futuro nem o tamanho de uma eventual queda.",
          "Forçar a estimativa a bater com a cotação esconde o efeito das hipóteses.",
          "A média do ano pode servir a outros estudos, mas não resolve uma dúvida sobre os dados ou as hipóteses da fórmula.",
        ],
      ),
      question(
        "Uma empresa vende alimentos e muitos clientes compram toda semana. O que esse hábito ajuda a entender?",
        [
          "Com que frequência as pessoas compram da empresa.",
          "Quanto sobra de lucro em cada venda.",
          "Qual parte das vendas já entrou no caixa.",
          "Quanto a empresa lucra a mais que os concorrentes.",
        ],
        [
          "Isso. Compras frequentes ajudam a explicar como a procura pelo produto se repete. Isso não elimina os riscos do negócio.",
          "Para saber o que sobra, também é preciso conhecer custos, despesas e impostos.",
          "Comprar toda semana não mostra quando a empresa recebeu o dinheiro.",
          "Para comparar lucros, é preciso consultar os resultados da empresa e dos concorrentes.",
        ],
      ),
      question(
        "O balanço mostra que uma empresa teve lucro. O que isso diz a quem tem ações?",
        [
          "O resultado foi positivo, mas parte do lucro pode ficar na empresa.",
          "O lucro do período já foi depositado na conta de cada acionista.",
          "O dinheiro das vendas já foi recebido no caixa da empresa.",
          "O valor a receber em dividendos é o lucro por ação do período.",
        ],
        [
          "Isso. O lucro é o resultado do período. O que será distribuído depende das regras e das decisões da empresa.",
          "O balanço mostra o resultado, não o pagamento aos acionistas.",
          "Uma venda a prazo pode entrar no resultado antes de o dinheiro chegar ao caixa.",
          "Lucro por ação não é o mesmo que dividendo por ação. A empresa pode reter parte do lucro.",
        ],
      ),
      question(
        "Uma empresa negocia ações ordinárias e preferenciais. O que ajuda a entender a diferença entre elas?",
        [
          "Consultar os direitos de cada classe, como voto e proventos.",
          "Comparar as cotações para descobrir qual classe tem direito a voto.",
          "Usar o preço de cada classe para estimar a prioridade nos pagamentos.",
          "Deduzir os direitos pelo final do código usado na bolsa.",
        ],
        [
          "Isso. Confira as regras da empresa para entender quais direitos cada classe oferece.",
          "O preço não mostra os direitos de voto ligados à classe.",
          "A prioridade vem das regras da classe, não do preço de mercado.",
          "O código ajuda a identificar o papel, mas não descreve todos os seus direitos.",
        ],
      ),
      question(
        "Uma pessoa comprou na bolsa brasileira um BDR ligado a uma empresa estrangeira. O que ela comprou?",
        [
          "Um certificado que representa um ativo negociável do exterior.",
          "Uma ação comprada diretamente na bolsa de outro país.",
          "Uma cota de fundo brasileiro que investe em empresas estrangeiras.",
          "Um contrato que garante a compra futura de moeda estrangeira.",
        ],
        [
          "Isso. O BDR é um certificado negociado no Brasil que dá exposição ao ativo que ele representa.",
          "Com o BDR, a compra aqui é do certificado, não diretamente da ação na bolsa estrangeira.",
          "Um fundo tem cotas e uma carteira própria. O BDR é um certificado ligado a um ativo de referência.",
          "Um contrato de câmbio trata da troca de moedas, não da exposição a uma empresa por meio de um certificado.",
        ],
      ),
      question(
        "A ação caiu em um dia. Como investigar se a queda tem relação com o negócio?",
        [
          "Buscar o motivo da queda e conferir os resultados da empresa.",
          "Comparar a cotação com a máxima do mês e encerrar a análise.",
          "Usar o volume negociado como medida da qualidade do negócio.",
          "Usar apenas o percentual da queda para projetar os próximos meses.",
        ],
        [
          "Isso. Olhar notícias e resultados ajuda a separar uma oscilação do mercado de uma mudança no negócio.",
          "A distância da máxima do mês não explica por que o preço caiu.",
          "O volume mede a atividade na bolsa, não a qualidade da operação da empresa.",
          "Um movimento de um dia não basta para estimar o que vai acontecer nos meses seguintes.",
        ],
      ),
    ],
    sources: [
      {
        label: "CVM: lucro e fluxos de caixa (CPC 03)",
        href: "https://conteudo.cvm.gov.br/export/sites/cvm/menu/regulados/normascontabeis/cpc/CPC_03_R2_rev_14.pdf",
      },
      {
        label: "Portal do Investidor: Ações",
        href: "https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/acoes",
      },
      {
        label: "Portal do Investidor: BDRs",
        href: "https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/brazilian-depositary-receipts-bdrs",
      },
    ],
    availability: "available",
    videoSrc: "/videos/brazilian_equities.mp4",
    videoCaptionsSrc: "/videos/brazilian_equities.pt-BR.vtt",
    videoSummary: [
      "Uma ação representa uma pequena parte de uma empresa. Os direitos dependem do tipo de ação.",
      "Comprar uma ação envolve risco. O preço pode cair e a empresa não é obrigada a distribuir sempre o mesmo valor.",
    ],
  },
  international_etfs: {
    imageSrc: "/images/asset-classes/international-etfs.webp",
    thumbnailSrc: "/images/asset-classes/international-etfs.webp",
    description:
      "Entenda como ETFs internacionais funcionam e quais fatores podem influenciar seus resultados.",
    courseLessons: [
      {
        title: "Como funciona um ETF internacional?",
        content:
          "ETF é um fundo com cotas negociadas em bolsa. Muitos buscam acompanhar um índice: uma carteira de referência com regras para escolher e combinar ativos. A cota dá exposição indireta à carteira do fundo; ela não transforma o investidor em dono direto de cada ativo.",
        examples: [
          {
            title: "Uma cesta pronta",
            icon: "layers",
            description:
              "Em vez de comprar cada item separadamente, a pessoa compra cotas de um fundo que reúne ativos conforme uma estratégia definida.",
          },
          {
            title: "Índice é uma regra de seleção",
            icon: "scale",
            description:
              "Como uma lista com critérios: ela define quais ativos entram e seus pesos. A carteira pode mudar quando as regras do índice mudam.",
          },
        ],
        question: question(
          "Quando você compra uma cota de ETF na bolsa, o que está adquirindo?",
          [
            "Uma participação em um fundo.",
            "Uma parte direta de cada empresa do fundo.",
            "Uma participação na bolsa de valores.",
            "Um título emitido por um banco.",
          ],
          [
            "Você compra uma cota do fundo, não cada ativo separadamente.",
            "Os ativos pertencem ao fundo. Você tem uma cota do fundo.",
            "A bolsa é onde a cota é negociada, não o que você compra.",
            "A cota representa parte de um fundo, não um empréstimo ao banco.",
          ],
        ),
      },
      {
        title: "Veja o que existe dentro do fundo",
        content:
          "Há ETFs de ações, renda fixa, setores e mercados diferentes. O nome ajuda a localizar o tema, mas o índice e a carteira mostram a exposição de verdade. Confira também se poucos ativos ou empresas pesam muito no resultado e quais custos estão descritos.",
        examples: [
          {
            title: "Mercado amplo",
            icon: "layers",
            description:
              "Pode reunir empresas de vários setores, mas algumas podem ter peso maior que outras.",
          },
          {
            title: "Setor ou renda fixa",
            icon: "scale",
            description:
              "Um ETF pode focar em um setor específico ou acompanhar títulos de renda fixa. A palavra ETF, sozinha, não diz qual é o risco.",
          },
        ],
        question: question(
          "Você quer saber se um ETF investe em ações ou em títulos de renda fixa. Onde procurar?",
          [
            "No índice e na composição da carteira.",
            "Na cotação mais recente da cota.",
            "No volume de cotas negociadas no último mês.",
            "Na data em que o fundo foi lançado.",
          ],
          [
            "A referência e a carteira mostram quais tipos de ativos o fundo reúne.",
            "A cotação mostra o preço de uma cota, não os ativos do fundo.",
            "O volume mostra quanto a cota foi negociada, não o tipo de ativo.",
            "A data de lançamento não mostra a composição da carteira.",
          ],
        ),
      },
      {
        title: "Subiu em dólar. E em reais?",
        content:
          "Câmbio é o preço de uma moeda em outra. Neste exemplo, um investimento sem proteção cambial subiu em dólares, mas cada dólar passou a valer menos em reais. Na conversão, os dois movimentos contam.",
        question: question(
          "Agora tente outro exemplo: o valor subiu de US$ 100 para US$ 120, e o dólar caiu de R$ 5 para R$ 4. Quanto vale agora em reais?",
          ["R$ 480", "R$ 600", "R$ 400", "R$ 500"],
          [
            "Isso! US$ 120 × R$ 4 dá R$ 480. O investimento subiu em dólares, mas caiu de R$ 500 para R$ 480.",
            "R$ 600 usa o preço antigo do dólar. Para o valor de hoje, use R$ 4.",
            "R$ 400 usa o valor antigo do investimento. Agora ele vale US$ 120.",
            "R$ 500 é o valor de antes. Multiplique os dois valores novos: 120 e 4.",
          ],
        ),
      },
      {
        title: "Diversificação não elimina riscos",
        content:
          "Um ETF pode reunir vários ativos, mas ainda está sujeito às oscilações e concentrações da estratégia que segue. Leia os documentos e entenda os custos.",
        question: question(
          "Um ETF investe em empresas de vários setores. Se a bolsa cair de forma generalizada, o que pode acontecer?",
          [
            "O fundo pode perder valor mesmo diversificado.",
            "O fundo só cai se todas as empresas caírem.",
            "O fundo cai na mesma proporção que a bolsa.",
            "O fundo mantém o valor até trocar a carteira.",
          ],
          [
            "Diversificar reduz a dependência de poucos ativos, mas não impede perdas.",
            "A queda de parte dos ativos pode derrubar o fundo, dependendo dos pesos.",
            "A variação do fundo depende da própria carteira, não da bolsa inteira.",
            "O valor dos ativos pode cair mesmo que a carteira continue igual.",
          ],
        ),
      },
    ],
    assessment: [
      question(
        "Dois ETFs têm nomes parecidos. O que ajuda a descobrir se eles investem no mesmo mercado?",
        [
          "O índice e a carteira de cada fundo.",
          "O preço da cota de cada fundo hoje.",
          "O mês em que cada fundo foi lançado.",
          "O número de cotas negociadas no dia.",
        ],
        [
          "O índice mostra a referência; a carteira revela o que o fundo reúne.",
          "O preço de uma cota não mostra quais ativos estão no fundo.",
          "A data de lançamento não diz onde o fundo investe.",
          "O volume de negócios indica atividade na bolsa, não a composição do fundo.",
        ],
      ),
      question(
        "Um investimento sem proteção cambial continua valendo US$ 100. O dólar passa de R$ 5 para R$ 6. O que acontece com seu valor em reais, sem contar custos?",
        [
          "Sobe de R$ 500 para R$ 600.",
          "Cai de R$ 600 para R$ 500.",
          "Continua valendo os mesmos R$ 500.",
          "Continua valendo os mesmos R$ 600.",
        ],
        [
          "O valor em dólares não mudou, mas cada dólar passou a valer mais reais.",
          "A ordem está invertida: o dólar subiu de R$ 5 para R$ 6.",
          "R$ 500 era o valor antes da alta do dólar.",
          "R$ 600 é o valor novo, não o valor dos dois momentos.",
        ],
      ),
      question(
        "Um ETF internacional é negociado em reais e não tem proteção cambial. Qual afirmação vale?",
        [
          "O câmbio ainda pode afetar o valor.",
          "O preço em reais elimina o risco cambial.",
          "O câmbio afeta só quem compra em dólar.",
          "A moeda dos ativos deixa de importar.",
        ],
        [
          "A moeda em que a cota é negociada não elimina a exposição ao câmbio.",
          "A cota pode ser negociada em reais e ainda variar com o câmbio.",
          "A exposição pode existir mesmo para quem compra em reais.",
          "A moeda dos ativos ainda pode afetar o resultado visto em reais.",
        ],
      ),
      question(
        "Um ETF tem 100 empresas, mas cinco delas somam 60% da carteira. O que isso mostra?",
        [
          "Boa parte da carteira está nessas cinco empresas.",
          "Cada empresa tem o mesmo peso dentro do fundo.",
          "O número de empresas impede grandes oscilações.",
          "As outras empresas têm mais peso quando somadas.",
        ],
        [
          "Essas cinco empresas pesam mais que todas as demais juntas.",
          "Se o peso fosse igual, cinco de cem somariam 5%, não 60%.",
          "Ter muitas empresas não impede perdas nem elimina a concentração.",
          "As outras 95 empresas somam 40%, menos que os 60% das cinco.",
        ],
      ),
      question(
        "Uma pessoa quer investir em vários setores. Para comparar dois ETFs, o que deve olhar primeiro?",
        [
          "Quais setores cada fundo inclui e quanto pesam.",
          "Qual dos fundos teve a maior alta no último mês.",
          "Qual dos fundos cobra a menor taxa por ano.",
          "Em qual dos fundos a cota custa menos hoje.",
        ],
        [
          "A carteira e os pesos mostram se o ETF distribui a exposição entre setores.",
          "A alta recente não revela como o fundo distribui o dinheiro entre setores.",
          "O custo importa, mas a taxa não mostra se a carteira atende ao objetivo.",
          "O preço de uma cota não diz quais setores fazem parte do fundo.",
        ],
      ),
      question(
        "Um ETF segue um índice de ações. Para que serve esse índice?",
        [
          "Dar ao fundo uma referência de ativos e pesos.",
          "Fixar o preço da cota em cada dia de pregão.",
          "Definir quanto o fundo cobra de seus cotistas.",
          "Mostrar todos os negócios feitos com as cotas do fundo.",
        ],
        [
          "O índice tem regras para selecionar os ativos da referência e definir seus pesos.",
          "O preço da cota negociada é formado na bolsa, não fixado pelo índice.",
          "Os custos do fundo estão nos documentos do próprio fundo.",
          "Os negócios com as cotas são registrados pela bolsa, não pelo índice.",
        ],
      ),
      question(
        "Dois ETFs seguem índices diferentes, mas as cinco maiores empresas dos dois são as mesmas. O que conferir antes de comprar os dois para diversificar?",
        [
          "O peso das empresas repetidas nos dois fundos.",
          "O total de empresas, sem olhar se elas se repetem.",
          "A diferença entre os preços de uma cota de cada ETF.",
          "A diferença entre os dias de lançamento dos fundos.",
        ],
        [
          "Comprar os dois pode reforçar a exposição às mesmas empresas, dependendo dos pesos.",
          "Somar empresas sem descontar as repetidas exagera a variedade da carteira.",
          "O preço de uma cota não revela quanto das carteiras está nas mesmas empresas.",
          "As datas de lançamento não mostram quais empresas aparecem nas duas carteiras.",
        ],
      ),
      question(
        "Dois ETFs têm carteiras e resultados brutos iguais, mas cobram taxas diferentes. Se todo o resto for igual, o que muda?",
        [
          "A taxa maior reduz mais o retorno líquido.",
          "A taxa maior aumenta o retorno líquido.",
          "A taxa não afeta o retorno dos cotistas.",
          "A taxa muda o resultado bruto do índice.",
        ],
        [
          "O retorno líquido é o que sobra depois dos custos. Uma taxa maior desconta mais.",
          "A taxa é um custo: ela diminui o que sobra, não aumenta.",
          "As taxas são descontadas do fundo e afetam o resultado de quem tem cotas.",
          "A taxa do fundo não muda o desempenho do índice usado como referência.",
        ],
      ),
      question(
        "O dólar subiu, mas o valor total investido num ETF internacional sem proteção cambial caiu em reais. O que pode explicar isso?",
        [
          "A queda dos ativos superou a alta do dólar.",
          "A alta do dólar reduziu seu valor em reais.",
          "A carteira subiu e o dólar reforçou a alta.",
          "Um desdobramento reduziu o valor investido.",
        ],
        [
          "A queda da carteira pode mais que compensar o ganho na conversão para reais.",
          "Com o dólar mais caro, cada dólar vale mais reais, não menos.",
          "Se os dois subiram, eles não explicam a queda pela conversão.",
          "Num desdobramento, aumenta a quantidade de cotas e cai o preço unitário sem reduzir, por si só, o valor total.",
        ],
      ),
      question(
        "Um ETF investe só em empresas de tecnologia. Outro reúne empresas de vários setores. O que muda no primeiro?",
        [
          "Ele fica mais exposto ao setor de tecnologia.",
          "Ele fica menos exposto a problemas da tecnologia.",
          "Ele distribui o risco entre vários setores.",
          "Ele passa a ter o mesmo risco que uma única empresa.",
        ],
        [
          "O desempenho fica mais ligado ao que acontece com esse setor.",
          "Um problema que afeta o setor pode atingir várias empresas do ETF ao mesmo tempo.",
          "O primeiro reúne um setor, enquanto o segundo reúne vários.",
          "Concentrar-se em um setor não é o mesmo que depender de uma única empresa.",
        ],
      ),
    ],
    sources: [
      {
        label: "Portal do Investidor: Fundos de índice (ETFs)",
        href: "https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/etfs",
      },
      {
        label: "Portal do Investidor: Como escolher um ETF",
        href: "https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/etfs/como-escolher-um-etf",
      },
      {
        label: "Portal do Investidor: Riscos dos ETFs",
        href: "https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/etfs/riscos",
      },
    ],
    availability: "available",
    videoSrc: "/videos/international_etfs.mp4",
    videoCaptionsSrc: "/videos/international_etfs.pt-BR.vtt",
    videoSummary: [
      "Um ETF é um fundo negociado em bolsa. Muitos seguem um índice, que define quais ativos entram naquela cesta.",
      "Ao comprar uma cota, você participa da carteira do fundo, sem comprar diretamente cada ativo. O câmbio também pode afetar o valor.",
    ],
  },
  fixed_income: {
    imageSrc: "/images/asset-classes/fixed-income-office.webp",
    thumbnailSrc: "/images/asset-classes/fixed-income-office.webp",
    description:
      "Conheça regras de remuneração, prazos, liquidez e riscos dos produtos de renda fixa.",
    courseLessons: [
      {
        title: "O que é renda fixa?",
        content:
          "Na renda fixa, as regras de remuneração são definidas na aplicação: podem ser prefixadas, acompanhar uma taxa ou combinar critérios. CDB, LCI e LCA são exemplos de títulos bancários: você empresta recursos à instituição emissora, que assume o compromisso previsto no título. Cada um tem regras próprias de remuneração, prazo e resgate.",
        examples: [
          {
            title: "CDB",
            icon: "bank",
            description:
              "Certificado de Depósito Bancário: um título pelo qual a instituição financeira capta dinheiro e se compromete a devolvê-lo conforme as condições combinadas.",
          },
          {
            title: "LCI e LCA",
            icon: "bank",
            description:
              "Letras de Crédito Imobiliário e do Agronegócio. São títulos bancários com lastro ligado aos créditos desses setores; não significam que cada aplicação financie um imóvel ou uma fazenda específicos.",
          },
          {
            title: "Tesouro Direto",
            icon: "file",
            description:
              "São títulos públicos federais: ao investir, você empresta recursos ao governo federal, conforme as regras daquele título.",
          },
          {
            title: "Debênture",
            icon: "building",
            description:
              "É uma forma de uma empresa captar recursos de investidores. A empresa assume os pagamentos previstos, e o risco de crédito precisa ser considerado.",
          },
          {
            title: "A ‘caixinha’ do aplicativo",
            icon: "package",
            description:
              "É um nome de recurso para guardar dinheiro, não um tipo único de investimento. O produto por trás pode variar: confira o nome e as condições da aplicação mostrada no app.",
          },
        ],
        question: question(
          "Quando um título é chamado de renda fixa, o que você conhece antes de aplicar?",
          [
            "A regra usada para calcular o rendimento.",
            "O preço de venda do título em qualquer dia.",
            "A taxa de inflação até o dia do vencimento.",
            "O lucro do banco que emitiu o título.",
          ],
          [
            "A regra é definida na contratação. O valor final pode depender, por exemplo, de um índice que ainda vai mudar.",
            "O preço de uma venda antes do vencimento pode mudar.",
            "A inflação futura não é conhecida, mesmo quando um título usa esse índice para calcular o rendimento.",
            "O lucro do banco não define o que torna um título renda fixa.",
          ],
        ),
      },
      {
        title: "O dinheiro fica disponível a tempo?",
        content:
          "Liquidez é a facilidade de transformar a aplicação em dinheiro. Para uma conta com data marcada, veja quando o dinheiro cai, não só quando dá para pedir o resgate.",
        examples: [
          {
            title: "Quando você precisa",
            icon: "clock",
            description: "Ana tem uma conta para pagar no dia 20.",
          },
          {
            title: "Quando pode pedir",
            icon: "file",
            description:
              "Na aplicação do exemplo, Ana pode pedir no dia 18. Antes disso, ela não consegue retirar: é a carência.",
          },
          {
            title: "Quando cai na conta",
            icon: "bank",
            description:
              "O dinheiro cai no dia 19, a tempo da conta. Já o vencimento é a data de fim da aplicação, que pode ser mais tarde.",
          },
        ],
        question: question(
          "Uma conta vence dia 10. Uma oferta libera o dinheiro no dia 8; a outra, só dia 12. Qual informação resolve a dúvida de prazo?",
          [
            "O dinheiro precisa cair até o dia 10. A oferta do dia 8 atende a esse prazo.",
            "A oferta do dia 12 serve se permitir pedir o resgate antes do dia 10.",
            "As duas atendem, porque a diferença é de poucos dias.",
            "Só a taxa de rendimento diz se dá para pagar no dia 10.",
          ],
          [
            "Isso! Para essa conta, importa quando o dinheiro fica disponível. A taxa é outra parte da comparação.",
            "Pedir é diferente de receber. Se o dinheiro só cair dia 12, chega depois da conta.",
            "Poucos dias já fazem diferença. Dia 12 vem depois do vencimento da conta.",
            "A taxa não indica a data em que o dinheiro entra na sua conta. Confira as regras de resgate.",
          ],
        ),
      },
      {
        title: "Emissor e proteção também importam",
        content:
          "O risco de crédito está ligado à capacidade de pagamento do emissor. Veja quem emite, quais proteções se aplicam e seus limites, sem tratar proteção como garantia universal.",
        question: question(
          "Quando uma ficha alerta para risco de crédito, que situação ela está descrevendo?",
          [
            "Quem emitiu o título pode deixar de pagar o combinado.",
            "O preço do título pode cair numa venda antes do prazo.",
            "A inflação pode reduzir o poder de compra do rendimento.",
            "O dinheiro pode demorar a cair depois de pedir o resgate.",
          ],
          [
            "Risco de crédito é a possibilidade de o emissor não cumprir o pagamento.",
            "A mudança no preço de venda é um risco de mercado, mesmo que o emissor pague em dia.",
            "A perda de poder de compra é um efeito da inflação, não do emissor deixar de pagar.",
            "O prazo para receber é uma questão de liquidez, não de capacidade de pagar do emissor.",
          ],
        ),
      },
      {
        title: "Compare condições, não só a taxa anunciada",
        content:
          "Prazo, indexador, liquidez, emissor, custos e proteções compõem a comparação. Uma taxa maior pode vir acompanhada de condições e riscos diferentes.",
        question: question(
          "Você separou dinheiro para usar daqui a seis meses. Uma oferta paga mais, mas só libera o dinheiro em um ano. O que fazer nessa comparação?",
          [
            "Priorizar ofertas que pagam até o dia em que vai usar o dinheiro.",
            "Priorizar a maior taxa e verificar o resgate daqui a seis meses.",
            "Priorizar o prazo maior para deixar o dinheiro rendendo mais.",
            "Priorizar a oferta do banco que você usa para pagar as contas.",
          ],
          [
            "Primeiro descarte o que não libera o dinheiro a tempo. Depois, compare taxas, custos e riscos do que sobrou.",
            "Se o dinheiro só fica disponível em um ano, esperar seis meses para checar não resolve.",
            "O prazo mais longo não atende à data em que você precisa usar o dinheiro.",
            "Ter conta no banco não muda o prazo de resgate do título.",
          ],
        ),
      },
    ],
    assessment: [
      question(
        "Você pode precisar do dinheiro antes do vencimento. O que vale conferir na ficha do título?",
        [
          "Quando posso pedir para sair e em que condições?",
          "Quanto o título pagou para quem ficou até o fim?",
          "Com que frequência o saldo aparece no aplicativo?",
          "Qual taxa vale para quem aplica pela primeira vez?",
        ],
        [
          "Confira quando é permitido pedir o resgate ou vender e quais são as condições dessa saída.",
          "As aplicações que chegaram ao vencimento não dizem se você pode sair antes.",
          "Ver o saldo é diferente de ter o dinheiro disponível para usar.",
          "A taxa anunciada ajuda na comparação, mas não diz quando o dinheiro fica disponível.",
        ],
      ),
      question(
        "Dois títulos anunciam taxas diferentes. Antes de escolher o de taxa maior, como comparar as ofertas?",
        [
          "Compare prazos, regras de resgate, custos e riscos de cada um.",
          "Compare o rendimento passado e escolha o mais estável.",
          "Compare as taxas pelo número, mesmo com regras diferentes.",
          "Compare só os valores mínimos para começar a aplicar.",
        ],
        [
          "Uma taxa maior não compensa automaticamente um prazo ruim para você, mais custos ou um risco maior. Confira também como cada taxa é calculada.",
          "O rendimento passado não substitui a leitura das condições atuais.",
          "Uma taxa fixa e um percentual de um índice, por exemplo, não podem ser comparados só pelo número.",
          "O valor mínimo diz quanto você precisa para aplicar, não qual oferta combina com sua necessidade.",
        ],
      ),
      question(
        "Você pagou R$ 1.000 por um título. Hoje, antes do vencimento, consegue vendê-lo por R$ 920. Sem contar impostos ou taxas, o que acontece se aceitar?",
        [
          "Você recebe R$ 920, então perde R$ 80 na venda do título.",
          "Você recebe R$ 1.000, pois o preço pago vale até o vencimento.",
          "Você recebe R$ 920 e os outros R$ 80 caem quando o título vence.",
          "Você recebe R$ 1.080, pois os R$ 80 entram como rendimento.",
        ],
        [
          "O preço da venda é R$ 920. Comparado aos R$ 1.000 pagos, isso dá uma perda de R$ 80.",
          "O preço pago na compra não garante o valor de uma venda antes do vencimento.",
          "Ao vender, você deixa de ter o título. O valor da venda não será completado no vencimento.",
          "A diferença é uma perda, porque o preço da venda é menor que o da compra.",
        ],
      ),
      question(
        "Você encontrou uma opção chamada «caixinha» no aplicativo. Onde verificar o que ela faz com seu dinheiro?",
        [
          "Na ficha que informa qual investimento a caixinha usa.",
          "No comprovante que mostra quanto você transferiu.",
          "No gráfico do saldo acumulado desde o primeiro depósito.",
          "No histórico das datas em que você colocou dinheiro.",
        ],
        [
          "Caixinha é o nome de um recurso do aplicativo. Na ficha você descobre o produto por trás dele e as condições de aplicação e resgate.",
          "O valor transferido não identifica o produto em que ele foi aplicado.",
          "O gráfico mostra a evolução do saldo, não as regras do investimento.",
          "As datas de depósito não dizem qual investimento está por trás da caixinha.",
        ],
      ),
      question(
        "A ficha de um título menciona uma garantia. Como conferir se ela vale para o dinheiro que você quer aplicar?",
        [
          "Veja se o produto e o emissor se enquadram nas regras e confira os limites.",
          "Veja se o banco oferece garantia em algum produto e conte com ela em todos.",
          "Veja se a aplicação está no seu CPF e conte com cobertura de todo o saldo.",
          "Veja se o título paga juros fixos e conte com proteção contra a inflação.",
        ],
        [
          "A cobertura depende do produto, do emissor e das regras e limites da garantia oferecida.",
          "A garantia de um produto não se estende automaticamente aos demais.",
          "O registro no seu CPF não elimina limites nem torna qualquer saldo elegível.",
          "Uma taxa fixa não garante rendimento acima da inflação.",
        ],
      ),
      question(
        "Quando você compra um CDB, que compromisso a instituição financeira assume?",
        [
          "Pagar conforme as condições do título que ela emitiu.",
          "Dividir o lucro conforme a participação que você comprou.",
          "Repassar os aluguéis dos imóveis comprados para você.",
          "Distribuir o resultado de uma carteira de ações em cotas.",
        ],
        [
          "O CDB é um título emitido para captar dinheiro. A instituição assume o pagamento nas condições contratadas.",
          "Quem compra um CDB não vira sócio nem recebe uma parte do lucro do banco.",
          "Receber aluguéis de imóveis não é o mecanismo de remuneração de um CDB.",
          "Um CDB não é uma cota de uma carteira de ações.",
        ],
      ),
      question(
        "A sigla indica o tipo de crédito que dá lastro ao título, ou seja, que serve de base para ele. Qual é a diferença entre LCI e LCA?",
        [
          "LCI: crédito imobiliário. LCA: crédito do agronegócio.",
          "LCI: crédito do agronegócio. LCA: crédito imobiliário.",
          "LCI: crédito ao consumidor. LCA: crédito do agronegócio.",
          "LCI: crédito imobiliário. LCA: crédito para veículos.",
        ],
        [
          "A LCI tem lastro em créditos do setor imobiliário. O da LCA vem de créditos do agronegócio.",
          "Os setores estão invertidos: LCI é do setor imobiliário e LCA, do agronegócio.",
          "O lastro da LCI está no crédito imobiliário, não no crédito ao consumidor em geral.",
          "O lastro da LCA está no crédito do agronegócio, não no crédito para veículos.",
        ],
      ),
      question(
        "Um título diz «10% ao ano» e outro «100% do CDI». O que muda na forma de calcular o rendimento?",
        [
          "No primeiro, a taxa é fixa. No segundo, ela acompanha o CDI.",
          "No primeiro, a taxa segue o CDI. No segundo, ela fica fixa.",
          "Nos dois, a taxa anual fica definida no momento da compra.",
          "Nos dois, a taxa muda sempre que o CDI sobe ou cai.",
        ],
        [
          "10% ao ano é uma taxa já definida. Já 100% do CDI acompanha esse indicador ao longo do período.",
          "É o contrário: a segunda oferta acompanha o CDI, e a primeira fixa a taxa.",
          "Na segunda oferta, o percentual do CDI é conhecido, mas o valor futuro do CDI pode mudar.",
          "Apenas a segunda oferta está ligada ao CDI. A taxa contratada da primeira não muda com ele.",
        ],
      ),
      question(
        "Uma empresa oferece debêntures para financiar uma expansão. O que quem compra adquire?",
        [
          "Um título de dívida da empresa, com regras para receber o pagamento.",
          "Uma parte do capital da empresa, com direitos de acionista.",
          "Uma cota de um fundo que vai investir em outras empresas.",
          "Um depósito no banco que ficará responsável pelo pagamento.",
        ],
        [
          "Quem compra uma debênture empresta dinheiro à empresa e tem direito ao pagamento conforme as regras do título.",
          "Comprar a dívida da empresa não é o mesmo que comprar uma ação e virar sócio.",
          "A debênture é um título da empresa emissora, e não uma cota de fundo.",
          "O banco pode intermediar a venda, mas isso não transforma a debênture em depósito bancário.",
        ],
      ),
      question(
        "Você precisa pagar uma conta no dia 15 às 9h. Já conferiu os prazos no aplicativo. Qual opção deixa o dinheiro disponível a tempo?",
        [
          "Pedir o resgate no dia 13 e receber no dia 14 à tarde.",
          "Pedir o resgate no dia 12 e receber no dia 16.",
          "Pedir o resgate no dia 11 e receber no dia 17.",
          "Pedir o resgate no dia 14 e receber no dia 15 à tarde.",
        ],
        [
          "Receber no dia 14 deixa o dinheiro na conta antes do horário do pagamento.",
          "Pedir mais cedo não resolve quando o dinheiro só cai depois do vencimento.",
          "Vale a data em que o dinheiro entra na conta, não a data do pedido.",
          "O crédito cai no dia certo, mas depois do horário em que você precisa pagar.",
        ],
      ),
    ],
    sources: [
      {
        label: "Portal do Investidor: Liquidez",
        href: "https://www.gov.br/investidor/pt-br/investir/antes-de-investir/entenda-as-caracteristicas-dos-investimentos/liquidez",
      },
      {
        label: "Portal do Investidor: Características dos investimentos",
        href: "https://www.gov.br/investidor/pt-br/investir/antes-de-investir/entenda-as-caracteristicas-dos-investimentos",
      },
      {
        label: "Portal do Investidor: Títulos bancários",
        href: "https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/titulos-bancarios/titulos-bancarios",
      },
      {
        label: "Banco Central: O que são CDB e RDB?",
        href: "https://www.bcb.gov.br/meubc/faqs/p/o-que-sao-cdb-e-rdb",
      },
      {
        label: "Portal do Investidor: Títulos públicos",
        href: "https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/titulos-publicos",
      },
      {
        label: "Portal do Investidor: Debêntures",
        href: "https://www.gov.br/investidor/pt-br/investir/tipos-de-investimentos/debentures/",
      },
      {
        label: "Portal do Investidor: Risco e relação risco x retorno",
        href: "https://www.gov.br/investidor/pt-br/investir/antes-de-investir/entenda-as-caracteristicas-dos-investimentos/risco-e-a-relacao-risco-x-retorno",
      },
    ],
    availability: "available",
    videoSrc: "/videos/fixed_income.mp4",
    videoCaptionsSrc: "/videos/fixed_income.pt-BR.vtt",
    videoSummary: [
      "Renda fixa significa que você conhece a regra de remuneração antes de aplicar. O valor final nem sempre é conhecido desde o início.",
      "Confira o prazo, quando pode resgatar e os riscos de cada título. Poder resgatar antes não significa receber sempre o valor esperado.",
    ],
  },
};

export type ShuffledLearningOption = AssetClassLearningOption & {
  sourceIndex: number;
  isCorrect: boolean;
};

export function shuffleLearningOptions(
  options: AssetClassLearningOption[],
  correctOptionIndex: number,
  random: () => number = Math.random,
  previousOrder?: number[],
): ShuffledLearningOption[] {
  const result = options.map((option, sourceIndex) => ({
    ...option,
    sourceIndex,
    isCorrect: sourceIndex === correctOptionIndex,
  }));
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  if (previousOrder && result.length > 1) {
    const previousCorrectIndex = previousOrder.findIndex(
      (sourceIndex) => sourceIndex === correctOptionIndex,
    );
    const currentCorrectIndex = result.findIndex((option) => option.isCorrect);
    if (currentCorrectIndex === previousCorrectIndex) {
      const alternative = Math.floor(random() * (result.length - 1));
      const swapIndex =
        alternative < currentCorrectIndex ? alternative : alternative + 1;
      [result[currentCorrectIndex], result[swapIndex]] = [
        result[swapIndex],
        result[currentCorrectIndex],
      ];
    }
  }

  return result;
}

export function calculateLearningAssessmentScore(
  correctAnswers: number,
  totalQuestions: number,
) {
  if (totalQuestions <= 0) return 0;
  return Math.min(
    10,
    Math.round((Math.max(0, correctAnswers) / totalQuestions) * 100) / 10,
  );
}

export function hasAllLearningAnswers(
  answers: readonly (number | null)[],
): boolean {
  return answers.every((answer) => answer !== null);
}

export const learningAssessmentPassScore = 7;

export function getLearningClassHref(id: StrategyAssetClassId) {
  return `/aprender?class=${id}#class-content`;
}

export function resolveLearningClassId(
  value: string | string[] | undefined,
  defaultId: StrategyAssetClassId | null = null,
): StrategyAssetClassId | null {
  if (typeof value !== "string") return value === undefined ? defaultId : null;
  return strategyAssetClasses.some((assetClass) => assetClass.id === value)
    ? (value as StrategyAssetClassId)
    : null;
}

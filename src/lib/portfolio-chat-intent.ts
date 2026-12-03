import { reserveObjectiveId } from "@/lib/portfolio-objectives";

export type PortfolioChatIntent =
  | "objective-value"
  | "objective-gap"
  | "monthly-planned-contribution"
  | "portfolio-total"
  | "asset-value"
  | "asset-class-value"
  | "asset-list"
  | "reserve-yield"
  | "finance-compare"
  | "objective-review"
  | "portfolio-concentration"
  | "reconciliation-status"
  | "planning";

export type PortfolioChatObjectiveName = {
  id: string;
  name: string;
  kind?: string;
  purpose?: string | null;
};

export type PortfolioChatMatch = {
  intent: PortfolioChatIntent;
  objectiveId: string | null;
  objectiveAmbiguous: boolean;
  assetQuery?: string;
  cdiPercentage?: number;
  month?: string;
  compareMonth?: string;
  financeView?: "expenses" | "expense-drivers";
  review?: "missing" | "oldest" | "progress";
  dimension?: "asset" | "class" | "subclass" | "geography";
  limit?: number;
  reconciliationMode?: "summary" | "pending" | "confirmed";
  reconciliationSide?: "BUY" | "SELL";
  reconciliationClarification?: "historical" | "multiple_assets";
  requiresHistoricalConcentration?: boolean;
  assetClassId?:
    "fixed_income" | "brazilian_equities" | "international_etfs" | "fiis";
};

export type PortfolioChatManualPositionRequest = {
  product: string | null;
  institution: string | null;
  assetClass: "Renda fixa" | null;
  amount: number | null;
  currency: "BRL" | null;
  valueBasis: "total_value" | null;
  informationalCdiPercentage: number | null;
};

const manualPositionActionWords = [
  "adicionar",
  "cadastrar",
  "criar",
  "incluir",
  "registrar",
  "registre",
  "registra",
  "registro",
  "cadastre",
  "cadastro",
  "inserir",
  "insere",
  "lancar",
  "anotar",
  "salvar",
  "salva",
  "gravar",
  "grave",
  "comprei",
  "comprar",
  "apliquei",
  "aplicar",
  "investi",
  "investir",
  "adquiri",
  "adquirir",
  "coloquei",
];
const manualPositionObjectWords = [
  "posicao",
  "ativo",
  "investimento",
  "investimentos",
  "carteira",
  "aplicacao",
  "aplicacoes",
  "titulo",
  "titulos",
  "renda",
  "papel",
  "ativos",
  "cdb",
  "rdb",
  "lci",
  "lca",
  "debenture",
  "tesouro",
  "acao",
  "acoes",
  "fii",
  "fundo",
  "etf",
  "criptoativo",
  "criptomoeda",
];
const fixedIncomeProductWords = ["cdb", "rdb", "lci", "lca", "debenture"];
const manualProductLabels = [
  "cdb",
  "rdb",
  "lci",
  "lca",
  "debenture",
  "tesouro direto",
  "tesouro selic",
  "tesouro ipca",
  "tesouro prefixado",
  "acao",
  "acoes",
  "fii",
  "etf",
];

export function isPortfolioChatManualPositionRequest(message: string): boolean {
  const normalized = normalizePortfolioChatText(message);
  const words = new Set(normalized.split(" "));
  if (["nao", "nunca", "jamais"].some((word) => words.has(word))) {
    return false;
  }
  const requestsCreation = manualPositionActionWords.some((word) =>
    words.has(word),
  );
  const namesPosition = manualPositionObjectWords.some((word) =>
    words.has(word),
  );
  return requestsCreation && namesPosition;
}

export function isPortfolioChatManualPositionRequestAmbiguous(
  message: string,
): boolean {
  const normalized = normalizePortfolioChatText(message);
  const combinesConsultation =
    normalized.includes(" e ") &&
    /\b(ver|consultar|mostrar|visualizar)\b/.test(normalized) &&
    /\b(patrimonio|carteira|objetivo|reserva)\b/.test(normalized);

  return (
    isPortfolioChatManualPositionRequest(message) &&
    (recognizePortfolioChatMessage(message) !== null || combinesConsultation)
  );
}

function parseMentionedAmount(message: string): number | null {
  const rawMatch =
    /(?:r\$\s*)?(\d[\d.,]*)\s*(milh(?:ão|ões)|mil|reais|real|brl)\b/i.exec(
      message,
    );
  const currencyMatch = /r\$\s*(\d[\d.,]*)/i.exec(message);
  if (!rawMatch && !currencyMatch && /\bmil\s+reais?\b/i.test(message))
    return 1_000;
  const match =
    rawMatch ??
    (currencyMatch ? [currencyMatch[0], currencyMatch[1], "real"] : null);
  if (!match) return null;
  const compact = match[1].replace(/\s/g, "");
  const numeric = Number(
    compact.includes(",")
      ? compact.replace(/\./g, "").replace(",", ".")
      : /\.\d{3}$/.test(compact)
        ? compact.replace(/\./g, "")
        : compact,
  );
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  const multiplier = match[2].toLocaleLowerCase("pt-BR").startsWith("milh")
    ? 1_000_000
    : match[2].toLocaleLowerCase("pt-BR") === "mil"
      ? 1_000
      : 1;
  const amount = numeric * multiplier;
  return Number.isFinite(amount) ? amount : null;
}

/** Extracts only details stated clearly in an investment-registration utterance. */
export function parsePortfolioChatManualPositionRequest(
  message: string,
): PortfolioChatManualPositionRequest | null {
  const normalized = normalizePortfolioChatText(message);
  if (!isPortfolioChatManualPositionRequest(message)) return null;

  const productLabel = manualProductLabels.find((label) =>
    containsPhrase(normalized, label),
  );
  const bankMention = /\b(?:no|na|do|da)\s+banco\s+([a-z0-9]+)\b/.exec(
    normalized,
  );
  const genericInstitutionMention =
    /\b(?:no|na|do|da)\s+(?!cdi\b|cdb\b|rdb\b|brl\b)([a-z0-9]+)\b/.exec(
      normalized,
    );
  const institution = bankMention?.[1]
    ? `Banco ${bankMention[1]}`
        .split(" ")
        .map((word) => `${word[0]?.toLocaleUpperCase("pt-BR")}${word.slice(1)}`)
        .join(" ")
    : genericInstitutionMention?.[1]
      ? genericInstitutionMention[1]
          .split(" ")
          .map(
            (word) => `${word[0]?.toLocaleUpperCase("pt-BR")}${word.slice(1)}`,
          )
          .join(" ")
      : null;
  const product = productLabel ? productLabel.toLocaleUpperCase("pt-BR") : null;
  const assetClass = fixedIncomeProductWords.some((word) =>
    containsPhrase(normalized, word),
  )
    ? "Renda fixa"
    : null;
  const amount = parseMentionedAmount(message);
  const explicitCdiPercentage =
    /\b(\d+(?:[.,]\d+)?)\s*(?:%|por cento)\s*(?:do\s*)?cdi\b/i.exec(message);
  const informationalCdiPercentage =
    productLabel === "cdb"
      ? explicitCdiPercentage
        ? Number(explicitCdiPercentage[1].replace(",", "."))
        : 100
      : null;
  if (!product && amount === null) return null;

  return {
    product,
    institution,
    assetClass,
    amount,
    currency: amount === null ? null : "BRL",
    valueBasis: amount === null ? null : "total_value",
    informationalCdiPercentage,
  };
}

const reserveAliases = [
  "reserva",
  "minha reserva",
  "reserva de emergencia",
  "reserva emergencia",
  "reserva emergencial",
  "fundo de emergencia",
  "fundo emergencia",
  "dinheiro pra emergencia",
  "dinheiro para emergencia",
  "caixinha de emergencia",
  "pe de meia pra emergencia",
  "pe de meia para emergencia",
];

const valueKeywords = [
  "quanto",
  "quantos",
  "quantas",
  "qual",
  "quais",
  "valor",
  "valores",
  "saldo",
  "tenho",
  "tem",
  "possuo",
  "possui",
  "guardado",
  "guardei",
  "acumulado",
  "acumulei",
  "juntei",
  "economizei",
  "vale",
  "patrimonio",
  "conhecido",
];
const valueDetails = [
  "valor",
  "tenho",
  "tem",
  "guardado",
  "acumulado",
  "acumulei",
  "vale",
  "patrimonio",
];
const gapKeywords = [
  "falta",
  "faltam",
  "resta",
  "restam",
  "restante",
  "preciso",
  "precisaria",
  "atingir",
  "atingido",
  "completar",
  "completo",
  "diferenca",
  "distancia",
  "meta",
];
const contributionKeywords = [
  "aporte",
  "aportes",
  "aportar",
  "invisto",
  "investir",
  "investimento",
  "guardar",
  "guardo",
  "depositar",
  "deposito",
  "contribuir",
  "contribuicao",
];
const planningKeywords = [
  "simular",
  "simulacao",
  "simule",
  "planejar",
  "planejamento",
  "planejado",
  "projecao",
  "projetar",
  "projetado",
  "preciso",
  "necessario",
  "tempo",
];
const portfolioKeywords = [
  "patrimonio",
  "carteira",
  "investimento",
  "investimentos",
];
const totalKeywords = ["total", "todo", "somando", "inteiro"];
const explicitPortfolioPhrases = [
  "patrimonio total da carteira",
  "patrimonio conhecido da carteira",
  "patrimonio da carteira",
  "valor total da carteira",
  "total da carteira",
  "valor da carteira",
  "carteira inteira",
];
const unsupportedBankAccountReferences = [
  "conta corrente",
  "conta bancaria",
  "conta da corretora",
  "conta do banco",
  "conta na corretora",
];

const intentClues: Record<PortfolioChatIntent, string[]> = {
  "portfolio-total": [
    "patrimonio",
    "carteira",
    "investimentos",
    "total",
    "somando",
    "inteiro",
    "tudo",
  ],
  "objective-value": [
    "objetivo",
    "saldo",
    "valor",
    "valores",
    "tenho",
    "quanto",
    "quantos",
    "quantas",
    "reserva",
    "guardado",
    "guardei",
    "acumulado",
    "juntei",
  ],
  "objective-gap": [
    "falta",
    "faltam",
    "meta",
    "atingir",
    "completar",
    "restante",
    "resta",
    "diferenca",
  ],
  "monthly-planned-contribution": [
    "aporte",
    "aportes",
    "aportar",
    "investir",
    "invisto",
    "mensal",
    "mes",
    "planejei",
    "pretendo",
    "guardar",
    "guardo",
  ],
  "asset-value": ["ativo", "ticker", "codigo", "empresa", "papel"],
  "asset-class-value": ["classe", "fiis", "acoes", "renda fixa", "etfs"],
  "asset-list": ["quais", "empresas", "acoes", "fiis", "listar"],
  "reserve-yield": [
    "rendimento",
    "rentabilidade",
    "juros",
    "cdi",
    "rende",
    "pinga",
  ],
  "finance-compare": [
    "gastos",
    "despesas",
    "receitas",
    "entradas",
    "saidas",
    "desembolso",
  ],
  "objective-review": ["objetivos", "metas", "desatualizadas", "progresso"],
  "portfolio-concentration": [
    "concentracao",
    "concentrada",
    "distribuicao",
    "alocacao",
    "exposicao",
  ],
  "reconciliation-status": [
    "conciliacao",
    "conciliar",
    "pendencias",
    "divergencias",
  ],
  planning: [
    "simular",
    "simulacao",
    "planejar",
    "planejamento",
    "projetar",
    "projecao",
    "cenario",
    "quando",
    "tempo",
  ],
};

const intentOrder: PortfolioChatIntent[] = [
  "portfolio-total",
  "objective-value",
  "objective-gap",
  "monthly-planned-contribution",
  "planning",
];

const assetClassAliases = [
  { id: "fixed_income", aliases: ["renda fixa"] },
  { id: "brazilian_equities", aliases: ["acoes e bdrs", "acoes", "bdrs"] },
  {
    id: "international_etfs",
    aliases: ["etfs internacionais", "etf internacional"],
  },
  {
    id: "fiis",
    aliases: ["fundos imobiliarios", "fundo imobiliario", "fiis", "fii"],
  },
] as const;

/** Returns deterministic, clue-based suggestions for questions not recognized directly. */
export function rankPortfolioChatIntentSuggestions(
  message: string,
  limit = 3,
): PortfolioChatIntent[] {
  const text = normalizePortfolioChatText(message);
  const words = new Set(text.split(" ").filter(Boolean));
  const candidates = recognizeDomainReads(message, text);
  if (candidates.length > 1)
    return candidates.map(({ intent }) => intent).slice(0, limit);
  if (words.size === 0 || limit <= 0) return [];
  const asksAboutUntrackedAccountBalance =
    unsupportedBankAccountReferences.some((reference) =>
      containsPhrase([...words].join(" "), reference),
    );
  if (
    asksAboutUntrackedAccountBalance &&
    hasKeyword(words, ["quanto", "saldo", "valor", "valores"])
  ) {
    return (["portfolio-total"] as PortfolioChatIntent[]).slice(0, limit);
  }

  return intentOrder
    .map((intent, order) => ({
      intent,
      order,
      score: intentClues[intent].reduce(
        (total, clue) => total + Number(words.has(clue)),
        0,
      ),
    }))
    .filter(({ score }) => score > 0)
    .sort((left, right) => right.score - left.score || left.order - right.order)
    .slice(0, limit)
    .map(({ intent }) => intent);
}

export function normalizePortfolioChatText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function containsPhrase(text: string, phrase: string): boolean {
  return ` ${text} `.includes(` ${phrase} `);
}

function hasKeyword(words: Set<string>, keywords: string[]): boolean {
  return keywords.some((keyword) => words.has(keyword));
}

function removeObjectiveCategoryTerms(text: string): string {
  const terms = objectiveCategoryTerms()
    .map(normalizePortfolioChatText)
    .sort((left, right) => right.length - left.length);

  return terms.reduce(
    (remaining, term) => remaining.replaceAll(` ${term} `, " ").trim(),
    ` ${text} `,
  );
}

function objectiveCategoryTerms() {
  return [
    ...reserveAliases,
    "objetivos pessoais",
    "objetivo pessoal",
    "metas pessoais",
    "investimentos de longo prazo",
    "investimento de longo prazo",
    "longo prazo",
  ];
}

function findObjectiveId(
  text: string,
  objectives: PortfolioChatObjectiveName[],
): { id: string | null; ambiguous: boolean } {
  const mentionedNames = objectives
    .map((objective) => ({
      id: objective.id,
      name: normalizePortfolioChatText(objective.name),
    }))
    .filter(({ name }) => name && containsPhrase(text, name));
  const distinctMentionedNames = [
    ...new Map(mentionedNames.map((match) => [match.id, match])).values(),
  ];
  if (distinctMentionedNames.length > 1 && text.includes(" e ")) {
    return { id: null, ambiguous: true };
  }
  const independentNames = distinctMentionedNames.filter(
    ({ name }) =>
      !distinctMentionedNames.some(
        (other) =>
          other.name !== name &&
          (other.name.includes(name) || name.includes(other.name)),
      ),
  );
  if (independentNames.length > 1) return { id: null, ambiguous: true };

  const matches = objectives.flatMap((objective) => {
    const terms =
      objective.id === reserveObjectiveId || objective.kind === "RESERVE"
        ? reserveAliases
        : objective.purpose === "PERSONAL_GOAL"
          ? ["objetivos pessoais", "objetivo pessoal", "metas pessoais"]
          : objective.purpose === "LONG_TERM_INVESTMENT"
            ? [
                "investimentos de longo prazo",
                "investimento de longo prazo",
                "longo prazo",
              ]
            : [];
    const namedObjective = normalizePortfolioChatText(objective.name);
    const matchingTerms = [...terms, namedObjective]
      .filter(Boolean)
      .map(normalizePortfolioChatText)
      .filter((term) => containsPhrase(text, term));
    return matchingTerms.map((name) => ({ id: objective.id, name }));
  });

  if (matches.length === 0) return { id: null, ambiguous: false };

  const longestMatchLength = Math.max(
    ...matches.map(({ name }) => name.length),
  );
  const mostSpecificMatches = matches.filter(
    ({ name }) => name.length === longestMatchLength,
  );
  const uniqueMatches = [
    ...new Map(mostSpecificMatches.map((match) => [match.id, match])).values(),
  ];

  if (uniqueMatches.length !== 1) return { id: null, ambiguous: true };
  return { id: uniqueMatches[0].id, ambiguous: false };
}

export function recognizePortfolioChatMessage(
  message: string,
  objectives: PortfolioChatObjectiveName[] = [],
): PortfolioChatMatch | null {
  const normalizedMessage = normalizePortfolioChatText(message);
  if (!normalizedMessage) return null;

  const domainReads = recognizeDomainReads(message, normalizedMessage);
  if (domainReads.length > 0)
    return domainReads.length === 1 ? domainReads[0] : null;

  if (/\b(?:gastei|quanto (?:eu )?gasto|despesas)\b/.test(normalizedMessage))
    return null;

  const explicitlyPortfolioWide = explicitPortfolioPhrases.some((phrase) =>
    containsPhrase(normalizedMessage, phrase),
  );
  const objective = explicitlyPortfolioWide
    ? { id: null, ambiguous: false }
    : findObjectiveId(normalizedMessage, objectives);
  const hasUnclassifiedPlanningClause =
    objective.id !== null &&
    normalizedMessage.includes(" e ") &&
    hasKeyword(new Set(normalizedMessage.split(" ")), [
      "simular",
      "simulacao",
      "planejar",
      "planejamento",
      "projetar",
      "projecao",
    ]);
  if (hasUnclassifiedPlanningClause) {
    objective.id = null;
    objective.ambiguous = true;
  }
  const hasNamedObjective = objective.id !== null || objective.ambiguous;
  const questionText = removeObjectiveCategoryTerms(normalizedMessage);
  const words = new Set(questionText.split(" ").filter(Boolean));
  const hasGapSignal = hasKeyword(words, gapKeywords);
  const hasContribution = hasKeyword(words, contributionKeywords);
  const hasPlannedContributionContext = hasKeyword(words, [
    "planejei",
    "planejado",
    "planejada",
    "previsto",
    "prevista",
    "pretendo",
    "planejo",
  ]);
  const hasMonthlyContext =
    hasPlannedContributionContext || hasKeyword(words, ["mensal", "mes"]);
  const hasPlanningAction = hasKeyword(words, planningKeywords);
  const hasPlanningTimeline =
    (words.has("tempo") || words.has("quando")) &&
    hasKeyword(words, [
      "atinjo",
      "atingir",
      "chego",
      "chegar",
      "completo",
      "completar",
    ]);
  const hasPlanningNeed =
    hasKeyword(words, ["preciso", "necessario", "precisaria"]) &&
    hasContribution;
  const hasScenarioContribution =
    hasKeyword(words, ["aportar", "investir", "guardar"]) &&
    words.has("mes") &&
    !hasPlannedContributionContext;
  const hasDesiredMilestone = words.has("quero") && words.has("chegar");
  const isPlanning =
    hasPlanningAction ||
    hasPlanningTimeline ||
    hasDesiredMilestone ||
    hasPlanningNeed ||
    hasScenarioContribution;
  const isMonthlyContribution =
    hasContribution && hasMonthlyContext && !isPlanning;
  const hasUnqualifiedContribution =
    hasContribution && !isMonthlyContribution && !isPlanning;
  const isGap =
    hasGapSignal &&
    !hasPlanningTimeline &&
    !hasPlanningNeed &&
    !hasScenarioContribution &&
    !hasPlanningAction;
  const isValue =
    !isPlanning &&
    (hasKeyword(words, [...valueDetails, "saldo", "conhecido"]) ||
      (words.has("quanto") &&
        !isGap &&
        !isMonthlyContribution &&
        !isPlanning &&
        !hasUnqualifiedContribution));
  const hasPortfolioContext = hasKeyword(
    new Set(normalizedMessage.split(" ")),
    portfolioKeywords,
  );
  const hasTotalContext = hasKeyword(
    new Set(normalizedMessage.split(" ")),
    totalKeywords,
  );
  const hasPortfolioValueQuestion =
    hasKeyword(words, valueDetails) || words.has("quanto");
  const hasGenericAccountReference =
    /\b(?:na|em|nas|nos)\s+(?:(?:minha|minhas|meu|meus)\s+)?contas?(?:\s+(?:hoje|agora|atualmente|neste\s+momento|no\s+momento))*\s*$/.test(
      normalizedMessage,
    );
  const hasUnsupportedBankAccountReference =
    unsupportedBankAccountReferences.some((reference) =>
      containsPhrase(normalizedMessage, reference),
    );
  if (isValue && hasUnsupportedBankAccountReference) {
    return null;
  }
  const matchedAssetClassIds = [
    ...new Set(
      assetClassAliases
        .filter(({ aliases }) =>
          aliases.some((alias) => containsPhrase(normalizedMessage, alias)),
        )
        .map(({ id }) => id),
    ),
  ];
  const classMatch = assetClassAliases
    .flatMap(({ id, aliases }) =>
      aliases
        .filter((alias) => containsPhrase(normalizedMessage, alias))
        .map((alias) => ({ id, alias })),
    )
    .sort((left, right) => right.alias.length - left.alias.length)[0];
  const asksForList = hasKeyword(words, ["quais", "listar", "liste", "lista"]);
  const requestsEquityList =
    asksForList &&
    hasKeyword(words, ["empresa", "empresas", "acao", "acoes", "bdr", "bdrs"]);
  const requestsFiiList =
    asksForList &&
    (hasKeyword(words, ["fii", "fiis"]) || classMatch?.id === "fiis");
  const supportedListClassIds = new Set(["brazilian_equities", "fiis"]);
  if (
    asksForList &&
    (matchedAssetClassIds.length > 1 ||
      matchedAssetClassIds.some((id) => !supportedListClassIds.has(id)) ||
      hasKeyword(words, ["etf", "etfs"]))
  ) {
    return null;
  }
  if (requestsEquityList || requestsFiiList) {
    return {
      intent: "asset-list",
      objectiveId: null,
      objectiveAmbiguous: false,
      assetClassId: requestsFiiList ? "fiis" : "brazilian_equities",
    };
  }
  const isAssetValueQuestion =
    hasPortfolioValueQuestion &&
    !explicitlyPortfolioWide &&
    !hasGenericAccountReference &&
    !isPlanning &&
    !isGap &&
    !isMonthlyContribution &&
    !objective.id &&
    !objective.ambiguous;
  if (isAssetValueQuestion && matchedAssetClassIds.length > 1) return null;
  const assetQuery = isAssetValueQuestion ? extractAssetQuery(message) : null;
  const hasObjectiveReference =
    hasNamedObjective ||
    hasKeyword(new Set(normalizedMessage.split(" ")), [
      "objetivo",
      "objetivos",
      "meta",
      "metas",
    ]);
  const hasSpecificReferent =
    /\b(?:da|do|de|na|no)\s+(?!carteira\b|investimentos?\b|patrimonio\b|reserva\b)[a-z]+\s*[?!.]*$/.test(
      normalizedMessage,
    );
  const isPortfolioTotal =
    explicitlyPortfolioWide ||
    (hasGenericAccountReference && hasPortfolioValueQuestion) ||
    (!hasObjectiveReference &&
      !hasSpecificReferent &&
      hasPortfolioValueQuestion &&
      (hasPortfolioContext || hasTotalContext));

  const matchedIntents: PortfolioChatIntent[] = [];
  const mixesPlanningAndGoalActions =
    isPlanning && hasGapSignal && normalizedMessage.includes(" e ");
  if (mixesPlanningAndGoalActions) return null;
  if (classMatch && isAssetValueQuestion && assetQuery === null) {
    return {
      intent: "asset-class-value",
      objectiveId: null,
      objectiveAmbiguous: false,
      assetClassId: classMatch.id,
    };
  }
  if (assetQuery) {
    return {
      intent: "asset-value",
      objectiveId: null,
      objectiveAmbiguous: false,
      assetQuery,
      ...(classMatch ? { assetClassId: classMatch.id } : {}),
    };
  }
  if (isPortfolioTotal && !isPlanning && !isGap && !isMonthlyContribution) {
    matchedIntents.push("portfolio-total");
  }
  if (
    isValue &&
    !explicitlyPortfolioWide &&
    !isPlanning &&
    !isMonthlyContribution &&
    !(isPortfolioTotal && !hasNamedObjective)
  ) {
    matchedIntents.push("objective-value");
  }
  if (isGap) matchedIntents.push("objective-gap");
  if (isMonthlyContribution)
    matchedIntents.push("monthly-planned-contribution");
  if (isPlanning) matchedIntents.push("planning");

  if (matchedIntents.length !== 1) return null;

  return {
    intent: matchedIntents[0],
    objectiveId: objective.id,
    objectiveAmbiguous: objective.ambiguous,
  };
}

export function parsePortfolioChatCdiPercentage(
  message: string,
): number | undefined {
  const match =
    /(?:^|\s)(\d{1,4}(?:[.,]\d{1,4})?)\s*%\s*(?:(?:do\s+)?CDI\b|$)/i.exec(
      message.trim(),
    );
  if (!match) return undefined;
  const value = Number(match[1].replace(",", "."));
  return value > 0 && value <= 1000 ? value : undefined;
}

/** Only resolve concise replies to the immediately presented list, never a new query. */
export function resolvePortfolioChatSuggestionReply(
  message: string,
  suggestions: PortfolioChatIntent[],
): PortfolioChatIntent | undefined {
  const text = normalizePortfolioChatText(message);
  const ordinals = [
    /^(?:1|(?:a )?(?:primeira|primeiro)(?: opcao)?|opcao 1)$/,
    /^(?:2|(?:a )?(?:segunda|segundo)(?: opcao)?|opcao 2)$/,
    /^(?:3|(?:a )?(?:terceira|terceiro)(?: opcao)?|opcao 3)$/,
  ];
  const index = ordinals.findIndex((pattern) => pattern.test(text));
  if (index !== -1) return suggestions[index];
  if (
    suggestions.length === 1 &&
    /^(?:sim|isso|isso mesmo|e isso|exato|pode ser)$/.test(text)
  ) {
    return suggestions[0];
  }
  return undefined;
}

const brazilianMonths = [
  "janeiro",
  "fevereiro",
  "marco",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

export function explicitChatMonths(
  message: string,
  now = new Date(),
): string[] {
  const current = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const year = Number(current.find((part) => part.type === "year")?.value);
  const month = Number(current.find((part) => part.type === "month")?.value);
  const relative = (offset: number) => {
    const date = new Date(Date.UTC(year, month - 1 + offset, 1));
    return date.toISOString().slice(0, 7);
  };
  const normalized = message
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\bmes retrasado\b/g, relative(-2))
    .replace(/\b(?:mes passado|mes anterior|mes que passou)\b/g, relative(-1))
    .replace(
      /\b(?:este mes|esse mes|neste mes|nesse mes|deste mes|desse mes|mes atual|mes de agora)\b/g,
      relative(0),
    )
    .replace(/\b(?:mes que vem|proximo mes)\b/g, relative(1));
  const pattern = new RegExp(
    `\\b(?:(20\\d{2})[-/](0[1-9]|1[0-2])|(${brazilianMonths.join("|")})(?:(?:\\s+de)?\\s+(20\\d{2}))?)\\b`,
    "g",
  );
  return [
    ...[...normalized.matchAll(pattern)].map((match) => {
      if (match[1]) return `${match[1]}-${match[2]}`;
      const index = brazilianMonths.indexOf(match[3]) + 1;
      return `${match[4] ?? (index > month ? year - 1 : year)}-${String(index).padStart(2, "0")}`;
    }),
  ];
}

export type PortfolioChatFinanceContext = {
  month: string;
  compareMonth?: string;
};

const comparisonDriverQuestion =
  /^(?:(?:e )?(?:(?:o )?que (?:mais )?pesou|o que (?:mais )?(?:mudou|contribuiu|explica|fez a diferenca)|(?:quais|que) categorias (?:mais )?(?:pesaram|mudaram|subiram|diminuiram)|(?:qual|quais) (?:foi|foram) (?:o maior|os maiores) (?:gasto|gastos|impactos))(?: (?:mais|nessa diferenca|na diferenca|entre os (?:dois )?meses|nessa variacao|nessa comparacao|nos gastos|nas despesas|pra essa diferenca|para essa diferenca))*|por que (?:eu )?gastei (?:mais|menos))$/;

export function resolvePortfolioChatFinanceFollowup(
  message: string,
  context: PortfolioChatFinanceContext | null,
  now = new Date(),
): PortfolioChatMatch | null {
  if (!context) return null;
  const text = normalizePortfolioChatText(message);
  const base = {
    intent: "finance-compare" as const,
    objectiveId: null,
    objectiveAmbiguous: false,
  };
  if (comparisonDriverQuestion.test(text)) {
    return {
      ...base,
      ...context,
      financeView: "expense-drivers",
    };
  }
  if (
    /^(?:e )?(?:(?:no|do) )?(?:mes )?(?:passado|anterior|retrasado)$/.test(text)
  ) {
    const anchor = new Date(context.month + "-01T00:00:00Z");
    anchor.setUTCMonth(
      anchor.getUTCMonth() - (text.endsWith("retrasado") ? 2 : 1),
    );
    return {
      ...base,
      month: anchor.toISOString().slice(0, 7),
      compareMonth: context.month,
      financeView: "expenses",
    };
  }
  const months = explicitChatMonths(message, now);
  const standalonePeriod = new RegExp(
    `^(?:e )?(?:(?:em|no|de) )?(?:${brazilianMonths.join("|")})(?: (?:de )?20\\d{2})?$|^(?:e )?(?:em )?20\\d{2} (?:0[1-9]|1[0-2])$|^(?:e )?(?:nesse mes|neste mes|este mes|esse mes|(?:no )?mes atual|(?:no )?mes que passou)$`,
  );
  if (months.length === 1 && standalonePeriod.test(text)) {
    return {
      ...base,
      month: months[0],
      ...(months[0] === context.month ? {} : { compareMonth: context.month }),
      financeView: "expenses",
    };
  }
  return null;
}

export function resolvePortfolioChatDomainFromSuggestion(
  message: string,
  intent: PortfolioChatIntent,
) {
  return recognizeDomainReads(
    message,
    normalizePortfolioChatText(message),
  ).find((match) => match.intent === intent);
}

function recognizeDomainReads(
  message: string,
  text: string,
): PortfolioChatMatch[] {
  const results: PortfolioChatMatch[] = [];
  const months = explicitChatMonths(message);
  const read = { objectiveId: null, objectiveAmbiguous: false };
  const aboutReserve = reserveAliases.some((alias) =>
    containsPhrase(text, alias),
  );
  const yieldSignal =
    /\b(rend[ea-z]*|rentabilidade|juros|cdi|lucr[oa-z]*|ping[aoe]\w*|cresce|crescimento)\b/.test(
      text,
    );
  const aboutFinance =
    /\b(gastei|gasto|gastos|despesa[s]?|receita[s]?|recebi|entrada[s]?|saida[s]?|financas|orcamento|desembolso|sobrou|sobra|sobrado)\b/.test(
      text,
    );
  const relativeCompare =
    /\b(compar[aeo]\w*|versus|vs|contra|comparacao|diferenca|aument[oa-z]*|diminui\w*|caiu|subiu|mud[oa-z]*|mais|menos)\b/.test(
      text,
    );
  const comparePeriod =
    /\b(mes|mensal|mensais|meses|passado|anterior)\b/.test(text) ||
    months.length > 0;
  if (
    aboutReserve &&
    yieldSignal &&
    !/\b(?:quanto do cdi|qual percentual do cdi)\b/.test(text)
  ) {
    results.push({
      ...read,
      intent: "reserve-yield",
      cdiPercentage: parsePortfolioChatCdiPercentage(message),
      month: months[0],
    });
  }
  if (aboutFinance && relativeCompare && comparePeriod) {
    const [first, second] = months;
    const chronological =
      /\bde (?:\d{4} \d{2}|[a-z]+)(?: de \d{4})? (?:pra|para|a|ate)\b/.test(
        text,
      );
    results.push({
      ...read,
      intent: "finance-compare",
      ...(first ? { month: second && chronological ? second : first } : {}),
      ...(second ? { compareMonth: chronological ? first : second } : {}),
    });
  }
  const monthlyExpenseQuestion = new RegExp(
    `^(?:(?:me (?:diz|fala|mostra)|quero saber) )?(?:quanto (?:que )?(?:eu )?(?:gastei|gasto)|(?:qual (?:foi|e) )?o (?:meu )?total (?:de|dos|das) (?:gastos|despesas|saidas)|(?:meus|minhas) (?:gastos|despesas|saidas))(?: (?:[dn]o )?mes (?:atual|passado|anterior|retrasado|de agora|que passou)| [dn]?[eo]s[st]e mes| (?:em |de )?(?:${brazilianMonths.join("|")}|20\\d{2} (?:0[1-9]|1[0-2]))(?: (?:de )?20\\d{2})?)?$`,
  );
  if (monthlyExpenseQuestion.test(text)) {
    const month = months[0];
    results.push({
      ...read,
      intent: "finance-compare",
      ...(month ? { month } : {}),
      financeView: "expenses",
    });
  }
  if (/\b(metas|objetivos)\b/.test(text)) {
    const missing =
      /\b(sem (?:saldo|valor|registro|atualizacao)|nao (?:tem|temos|informei|atualizei)|faltam? (?:um )?(?:saldo|valor)|cadastrei mas nao)\b/.test(
        text,
      );
    const oldest =
      /\b(desatualiz\w*|antig[oa]s?|atrasad[oa]s?|faz tempo|ha tempo|nao atualiz\w*)\b/.test(
        text,
      );
    const progress =
      /\b(mais (?:perto|adiantad[oa]s?|avancad[oa]s?)|cabeca da fila|quase la|maior progresso|proxim[ao]s? de (?:atingir|completar)|ranking)\b/.test(
        text,
      );
    if (missing || oldest || progress) {
      results.push({
        ...read,
        intent: "objective-review",
        review: missing ? "missing" : oldest ? "oldest" : "progress",
      });
    }
  }
  const resultLimitText =
    /\b(?:top|maiores?|principais)\s+(\d{1,2})\b|\b(\d{1,2})\s+(?:(?:maiores?|principais)|(?:ativos?|posicoes|classes|grupos)\s+(?:com|de)\s+maior)\b/.exec(
      text,
    );
  const requestedLimit = resultLimitText
    ? Number(resultLimitText[1] ?? resultLimitText[2])
    : undefined;
  const dimension =
    /\b(?:geografi\w*|regi(?:ao|oes)|paise?s|exterior|internaciona\w*|fora do brasil)\b/.test(
      text,
    )
      ? "geography"
      : /\b(?:subclass\w*|subcategor\w*|tipos? de (?:ativos?|investimentos?))\b/.test(
            text,
          )
        ? "subclass"
        : /\b(?:class(?:e|es)|categorias?)\b/.test(text)
          ? "class"
          : "asset";
  const portfolioContext =
    /\b(carteira|dinheiro|patrimonio|ativos?|investimentos?|alocacao|concentracao|exposicao)\b/.test(
      text,
    );
  const concentration =
    /\b(concentr\w*|alocac\w*|distribuic\w*|distribuid\w*|maiores? (?:pesos?|posicoes?|ativos?)|onde (?:ta|esta) (?:a )?(?:maior parte|maior fatia)|onde (?:eu )?(?:tenho|to com) mais|maior (?:peso|posicao|fatia)|pesa mais|predomina|top \d+)\b/.test(
      text,
    );
  // Simple existing asset/value lookups remain unchanged unless concentration or allocation is requested.
  if (
    (portfolioContext && concentration) ||
    (dimension === "geography" &&
      portfolioContext &&
      /\b(?:quanto|percentual|porcentagem|fatia|exposicao)\b/.test(text))
  ) {
    results.push({
      ...read,
      intent: "portfolio-concentration",
      dimension,
      ...(months.length > 0 ||
      /\b(?:ontem|anteontem|trimestre passado|ano passado)\b/.test(text)
        ? { requiresHistoricalConcentration: true }
        : {}),
      ...(requestedLimit ? { limit: Math.min(10, requestedLimit) } : {}),
    });
  }

  const asksConciliation = /\b(concili\w*|reconcili\w*)\b/.test(text);
  const aboutB3Trades =
    /\b(?:b3|bolsa|importa\w*)\b/.test(text) &&
    /\b(?:compras?|vendas?|negociacoes|operacoes|liquidaco(?:es|o)|movimenta\w*|pendencias?|bate\w*|casar?)\b/.test(
      text,
    );
  const unresolved =
    /\b(?:penden\w*|falta\w*|nao (?:bate\w*|cas\w*|concili\w*|confirm\w*)|sem (?:par|vinculo|confirmacao)|diverg\w*|por (?:casar|conciliar)|ficou de fora|ficaram de fora)\b/.test(
      text,
    );
  const resolved =
    /\b(?:ja (?:bate\w*|cas\w*|concili\w*|confirm\w*)|confirmad\w*|conciliad\w*|vinculad\w*)\b/.test(
      text,
    );
  const explicitMutation =
    /\b(?:cancela\w*|desvincul\w*|exclu\w*|apaga\w*)\b/.test(text);
  if (
    !explicitMutation &&
    (asksConciliation || (aboutB3Trades && (unresolved || resolved)))
  ) {
    const tickers = [
      ...new Set(
        [...text.matchAll(/\b[a-z]{4}\d{1,2}f?\b/g)].map(([ticker]) =>
          ticker.toUpperCase(),
        ),
      ),
    ];
    const buys = /\b(?:compras?|comprei|comprad[oa]s?)\b/.test(text);
    const sells = /\b(?:vendas?|vendi|vendid[oa]s?)\b/.test(text);
    const hasHistoricalFocus =
      months.length > 0 ||
      /\b(?:meses atras|ano passado|trimestre|semestre|desde|entre os dias|ontem|anteontem)\b/.test(
        text,
      );
    results.push({
      ...read,
      intent: "reconciliation-status",
      reconciliationMode:
        unresolved === resolved
          ? "summary"
          : unresolved
            ? "pending"
            : "confirmed",
      ...(buys !== sells ? { reconciliationSide: buys ? "BUY" : "SELL" } : {}),
      ...(tickers.length === 1 ? { assetQuery: tickers[0] } : {}),
      ...(hasHistoricalFocus
        ? { reconciliationClarification: "historical" as const }
        : tickers.length > 1
          ? { reconciliationClarification: "multiple_assets" as const }
          : {}),
    });
  }

  return results;
}

function extractAssetQuery(message: string): string | null {
  const prepositions = [...message.matchAll(/\b(?:em|no|na|de|do|da)\s+/gi)];
  const lastPreposition = prepositions.at(-1);
  if (!lastPreposition || lastPreposition.index === undefined) return null;
  const query = message
    .slice(lastPreposition.index + lastPreposition[0].length)
    .replace(/[?!.]+$/, "")
    .replace(
      /(?:\s+(?:hoje|agora|atualmente|neste\s+momento|no\s+momento))+$/i,
      "",
    )
    .replace(/^(?:um|uma|o|a|meu|minha)\s+/i, "")
    .replace(/\b(?:ativo|empresa|ticker|código|codigo|papel)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  const normalizedQuery = normalizePortfolioChatText(
    query.replace(/\s*\([^)]*\)/g, ""),
  );
  if (
    !query ||
    assetClassAliases.some(({ aliases }) =>
      aliases.some(
        (alias) => normalizePortfolioChatText(alias) === normalizedQuery,
      ),
    ) ||
    [
      "carteira",
      "patrimonio",
      "patrimonio conhecido",
      "investimento",
      "investimentos",
      "objetivo",
      "meta",
      "reserva",
      "longo prazo",
      "objetivos pessoais",
    ].includes(normalizedQuery)
  ) {
    return null;
  }
  return query;
}

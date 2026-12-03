import { describe, expect, it, vi } from "vitest";
import {
  isPortfolioChatManualPositionRequest,
  isPortfolioChatManualPositionRequestAmbiguous,
  normalizePortfolioChatText,
  parsePortfolioChatManualPositionRequest,
  rankPortfolioChatIntentSuggestions,
  parsePortfolioChatCdiPercentage,
  resolvePortfolioChatSuggestionReply,
  resolvePortfolioChatDomainFromSuggestion,
  resolvePortfolioChatFinanceFollowup,
  recognizePortfolioChatMessage,
} from "@/lib/portfolio-chat-intent";
import { reserveObjectiveId } from "@/lib/portfolio-objectives";

const objectives = [
  { id: reserveObjectiveId, name: "Reserva de emergência", kind: "RESERVE" },
  { id: "travel", name: "Viagem", purpose: "PERSONAL_GOAL" },
  { id: "house", name: "Casa nova", purpose: "PERSONAL_GOAL" },
  {
    id: "international-trip",
    name: "Viagem internacional",
    purpose: "PERSONAL_GOAL",
  },
];

describe("normalizePortfolioChatText", () => {
  it("normalizes accents, casing, punctuation, and repeated whitespace", () => {
    expect(normalizePortfolioChatText("  QUANTO falta, PRA META?! ")).toBe(
      "quanto falta pra meta",
    );
  });
});

describe("isPortfolioChatManualPositionRequest", () => {
  it.each([
    "Quero cadastrar uma posição manual",
    "Pode criar um ativo na carteira?",
    "Adicionar investimento",
    "Incluir posição",
    "Registrar uma posição",
  ])("recognizes an explicit manual position request: %s", (message) => {
    expect(isPortfolioChatManualPositionRequest(message)).toBe(true);
  });

  it.each([
    "Quanto tenho de viagem?",
    "Quero planejar uma posição",
    "Criar uma meta",
    "Não comprei CDB",
  ])(
    "does not treat a consultation or unrelated request as a position creation: %s",
    (message) => {
      expect(isPortfolioChatManualPositionRequest(message)).toBe(false);
    },
  );

  it("recognizes conversational investment purchases and only pre-fills explicit details", () => {
    expect(
      parsePortfolioChatManualPositionRequest(
        "Acabei de comprar mil reais de CDB no Banco Inter",
      ),
    ).toEqual({
      product: "CDB",
      institution: "Banco Inter",
      assetClass: "Renda fixa",
      amount: 1000,
      currency: "BRL",
      valueBasis: "total_value",
      informationalCdiPercentage: 100,
    });
    expect(
      parsePortfolioChatManualPositionRequest(
        "Comprei CDB a 112,5% do CDI no Banco Inter",
      ),
    ).toMatchObject({
      product: "CDB",
      institution: "Banco Inter",
      informationalCdiPercentage: 112.5,
    });
    expect(
      parsePortfolioChatManualPositionRequest("Quero comprar um celular"),
    ).toBeNull();
  });

  it.each([
    ["Comprei CDB por R$ 1.250,75", 1250.75],
    ["Comprei CDB por R$ 1.250", 1250],
    ["Comprei CDB por 2 mil reais", 2000],
    ["Comprei CDB por 1,5 milhão de reais", 1_500_000],
  ])("parses Portuguese currency amounts in %s", (message, amount) => {
    expect(parsePortfolioChatManualPositionRequest(message)).toMatchObject({
      amount,
      currency: "BRL",
      valueBasis: "total_value",
    });
  });

  it("rejects zero and amounts that overflow after applying a multiplier", () => {
    expect(
      parsePortfolioChatManualPositionRequest("Comprei CDB por R$ 0"),
    ).toMatchObject({ amount: null });
    expect(
      parsePortfolioChatManualPositionRequest(
        `Comprei CDB por ${"9".repeat(308)} mil reais`,
      ),
    ).toMatchObject({ amount: null });
  });

  it("captures a generic institution without inventing a bank name", () => {
    expect(
      parsePortfolioChatManualPositionRequest(
        "Quero cadastrar ETF na Vanguard",
      ),
    ).toEqual({
      product: "ETF",
      institution: "Vanguard",
      assetClass: null,
      amount: null,
      currency: null,
      valueBasis: null,
      informationalCdiPercentage: null,
    });
  });

  it("marks a purchase combined with a supported consultation as ambiguous", () => {
    expect(
      isPortfolioChatManualPositionRequestAmbiguous(
        "Comprei CDB e quero ver meu patrimônio",
      ),
    ).toBe(true);
    expect(
      isPortfolioChatManualPositionRequestAmbiguous(
        "Acabei de comprar CDB no Banco Inter",
      ),
    ).toBe(false);
    expect(
      isPortfolioChatManualPositionRequestAmbiguous("Não comprei CDB"),
    ).toBe(false);
  });
});

describe("recognizePortfolioChatMessage", () => {
  it.each([
    ["Quanto tenho de patrimônio conhecido?", "portfolio-total"],
    ["Quanto tenho ao todo?", "portfolio-total"],
    ["Quanto que eu tenho na minha conta hoje?", "portfolio-total"],
    ["Quanto tenho na conta agora?", "portfolio-total"],
    ["Quanto tenho na conta atualmente?", "portfolio-total"],
    ["Quanto tenho nas minhas contas hoje?", "portfolio-total"],
    ["Quanto tenho em conta neste momento?", "portfolio-total"],
    ["Qual o valor que tenho na carteira hoje?", "portfolio-total"],
    ["Qual é o meu patrimônio hoje?", "portfolio-total"],
    ["Qual é o patrimônio total da carteira?", "portfolio-total"],
    ["Qual valor total da minha carteira?", "portfolio-total"],
    ["Quero simular o patrimônio total da carteira", "planning"],
    [
      "Quanto planejei aportar por mês na Casa nova?",
      "monthly-planned-contribution",
    ],
    ["Qual o aporte mensal da viagem?", "monthly-planned-contribution"],
    ["Aporte mensal viagem", "monthly-planned-contribution"],
    [
      "Quanto pretendo investir por mês para a Viagem?",
      "monthly-planned-contribution",
    ],
    ["Quanto tenho na viagem?", "objective-value"],
    ["Quanto eu tenho de viagem?", "objective-value"],
    ["Quanto de viagem?", "objective-value"],
    ["Quanto de reserva?", "objective-value"],
    ["qual SALDO conhecido da CASA NOVA!", "objective-value"],
    ["Qual o valor da reserva de emergência?", "objective-value"],
    ["Quanto tem no fundo de emergência?", "objective-value"],
    ["Quanto está guardado na reserva emergencial?", "objective-value"],
    ["Quanto falta pra viagem?", "objective-gap"],
    ["Quanto falta viagem?", "objective-gap"],
    ["Qual a diferença para meta da casa nova?", "objective-gap"],
    ["O que falta para atingir a meta da Viagem?", "objective-gap"],
    ["Quanto falta para completar a Casa nova?", "objective-gap"],
    ["O que falta para chegar à meta da Viagem?", "objective-gap"],
    ["Qual é a distância da meta da Casa nova?", "objective-gap"],
    ["Quero SIMULAR um plano para viagem", "planning"],
    ["Simular viagem", "planning"],
    ["Quanto preciso aportar?", "planning"],
    ["Quero planejar para chegar a R$ 100 mil", "planning"],
    ["Quero chegar a R$ 100 mil", "planning"],
    ["Tempo para completar a meta", "planning"],
    ["Quando atinjo a meta?", "planning"],
    ["Qual aporte mensal necessário para a Viagem?", "planning"],
    ["Quanto guardar por mês para a Viagem?", "planning"],
    ["Em quanto tempo atinjo a meta da Casa nova?", "planning"],
  ] as const)("recognizes %s", (message, intent) => {
    expect(recognizePortfolioChatMessage(message, objectives)?.intent).toBe(
      intent,
    );
  });

  it.each([
    "Quanto tenho na minha conta corrente?",
    "Quanto tenho na conta da corretora hoje?",
    "Qual é o saldo da conta bancária agora?",
  ])(
    "does not treat an unsupported bank or brokerage account balance as a portfolio asset: %s",
    (message) => {
      expect(recognizePortfolioChatMessage(message)).toBeNull();
    },
  );

  it("resolves common emergency reserve names to the canonical reserve objective", () => {
    for (const message of [
      "Quanto eu tenho de reserva?",
      "Quanto tenho na minha reserva?",
    ]) {
      expect(recognizePortfolioChatMessage(message, objectives)).toMatchObject({
        intent: "objective-value",
        objectiveId: reserveObjectiveId,
        objectiveAmbiguous: false,
      });
    }

    for (const message of [
      "Qual o valor da reserva de emergência?",
      "Quanto tenho na reserva emergencial?",
      "Qual saldo do fundo de emergencia?",
    ]) {
      expect(recognizePortfolioChatMessage(message, objectives)).toMatchObject({
        intent: "objective-value",
        objectiveId: reserveObjectiveId,
        objectiveAmbiguous: false,
      });
    }
  });

  it("resolves named objectives and favors a more specific overlapping name", () => {
    expect(
      recognizePortfolioChatMessage("Quanto tenho na viagem?", objectives),
    ).toEqual({
      intent: "objective-value",
      objectiveId: "travel",
      objectiveAmbiguous: false,
    });
    expect(
      recognizePortfolioChatMessage(
        "Quanto tenho na viagem internacional?",
        objectives,
      ),
    ).toEqual({
      intent: "objective-value",
      objectiveId: "international-trip",
      objectiveAmbiguous: false,
    });
  });

  it("asks for clarification when a question names multiple objectives", () => {
    expect(
      recognizePortfolioChatMessage(
        "Quanto tenho na Viagem e na Casa nova?",
        objectives,
      ),
    ).toEqual({
      intent: "objective-value",
      objectiveId: null,
      objectiveAmbiguous: true,
    });
  });

  it("marks independent objectives joined by 'or' as ambiguous", () => {
    expect(
      recognizePortfolioChatMessage("Quanto tenho na Casa nova ou Viagem?", [
        { id: "house", name: "Casa nova" },
        { id: "travel", name: "Viagem" },
      ]),
    ).toMatchObject({
      objectiveId: null,
      objectiveAmbiguous: true,
    });
  });

  it("marks a shared objective category as ambiguous when several goals match", () => {
    expect(
      recognizePortfolioChatMessage("Quanto tenho em objetivos pessoais?", [
        { id: "travel", name: "Viagem", purpose: "PERSONAL_GOAL" },
        { id: "house", name: "Casa", purpose: "PERSONAL_GOAL" },
      ]),
    ).toMatchObject({
      objectiveId: null,
      objectiveAmbiguous: true,
    });
  });

  it.each([
    ["Quanto tenho em FIIs?", "fiis"],
    ["Quanto tenho em FIIs hoje?", "fiis"],
    ["Quanto tenho em FIIs neste momento?", "fiis"],
    ["Qual o valor atual de renda fixa?", "fixed_income"],
    ["Quanto tenho em ações e BDRs?", "brazilian_equities"],
    ["Quanto tenho em ETF internacional?", "international_etfs"],
  ] as const)(
    "recognizes current exposure to a supported class: %s",
    (message, assetClassId) => {
      expect(recognizePortfolioChatMessage(message)).toMatchObject({
        intent: "asset-class-value",
        assetClassId,
      });
    },
  );

  it.each([
    ["Quanto tenho em ITUB4?", "ITUB4"],
    ["Quanto tenho de ITUB4 hoje?", "ITUB4"],
    ["Qual o valor de ITUB4 agora?", "ITUB4"],
    ["Quanto tenho no código ITUB4?", "ITUB4"],
    ["Qual o valor da Petrobras?", "Petrobras"],
    ["Quanto tenho no CDB do Banco Inter?", "Banco Inter"],
  ] as const)(
    "extracts an explicit asset reference without guessing identity: %s",
    (message, assetQuery) => {
      expect(recognizePortfolioChatMessage(message)).toMatchObject({
        intent: "asset-value",
        assetQuery,
      });
    },
  );

  it.each([
    ["Quanto tenho em ações da Petrobras?", "Petrobras", "brazilian_equities"],
    ["Quanto tenho em FIIs da HGLG11?", "HGLG11", "fiis"],
  ] as const)(
    "resolves the asset named alongside a class: %s",
    (message, assetQuery, assetClassId) => {
      expect(recognizePortfolioChatMessage(message)).toMatchObject({
        intent: "asset-value",
        assetQuery,
        assetClassId,
      });
    },
  );

  it.each([
    ["Quais empresas estão na carteira?", "brazilian_equities"],
    ["Quais ações eu tenho?", "brazilian_equities"],
    ["Quais FIIs tenho?", "fiis"],
    ["Quais fundos imobiliários estão na carteira?", "fiis"],
  ] as const)(
    "recognizes a request to list current positions: %s",
    (message, assetClassId) => {
      expect(recognizePortfolioChatMessage(message)).toMatchObject({
        intent: "asset-list",
        assetClassId,
      });
    },
  );

  it("asks for clarification when a listing request combines equities and FIIs", () => {
    expect(
      recognizePortfolioChatMessage("Quais ações e FIIs tenho?"),
    ).toBeNull();
  });

  it.each([
    "Quais ações e ETFs eu tenho?",
    "Quais ETFs internacionais tenho?",
    "Quais ações, renda fixa e FIIs tenho?",
  ])(
    "does not silently narrow an unsupported or mixed listing: %s",
    (message) => {
      expect(recognizePortfolioChatMessage(message)).toBeNull();
    },
  );

  it("asks for clarification when a value request combines asset classes", () => {
    expect(
      recognizePortfolioChatMessage("Quanto tenho em ações e FIIs?"),
    ).toBeNull();
  });

  it("recognizes purpose keywords but not a custom objective label", () => {
    expect(
      recognizePortfolioChatMessage("Quanto de longo prazo?"),
    ).toMatchObject({
      intent: "objective-value",
      objectiveId: null,
      objectiveAmbiguous: false,
    });
    expect(
      recognizePortfolioChatMessage("Quanto de longo prazo?", [
        {
          id: "long-term",
          name: "Investimento da família",
          purpose: "LONG_TERM_INVESTMENT",
        },
      ]),
    ).toEqual({
      intent: "objective-value",
      objectiveId: "long-term",
      objectiveAmbiguous: false,
    });
  });

  it("uses the named objective instead of inferring from the shared purpose", () => {
    expect(
      recognizePortfolioChatMessage("Quanto falta para a viagem?", [
        { id: "one", name: "Viagem", purpose: "PERSONAL_GOAL" },
        { id: "two", name: "Carro", purpose: "PERSONAL_GOAL" },
      ]),
    ).toEqual({
      intent: "objective-gap",
      objectiveId: "one",
      objectiveAmbiguous: false,
    });
  });

  it("does not infer a goal from custom names and asks about mixed planning clues", () => {
    expect(
      recognizePortfolioChatMessage(
        "Quanto falta para Viagem e Casa nova?",
        objectives,
      ),
    ).toEqual({
      intent: "objective-gap",
      objectiveId: null,
      objectiveAmbiguous: true,
    });
    expect(
      recognizePortfolioChatMessage(
        "Quanto falta para Viagem e Viagem internacional?",
        objectives,
      ),
    ).toEqual({
      intent: "objective-gap",
      objectiveId: null,
      objectiveAmbiguous: true,
    });
    expect(
      recognizePortfolioChatMessage(
        "Quero simular um plano para reserva de emergência e Viagem",
        objectives,
      ),
    ).toEqual({
      intent: "planning",
      objectiveId: null,
      objectiveAmbiguous: true,
    });
  });

  it("marks a named goal as ambiguous when combined with planning intent", () => {
    expect(
      recognizePortfolioChatMessage("Quero simular e planejar a Viagem", [
        { id: "travel", name: "Viagem" },
      ]),
    ).toMatchObject({
      intent: "planning",
      objectiveId: null,
      objectiveAmbiguous: true,
    });
  });

  it("does not match partial objective names, unknown wording, or mixed intents", () => {
    expect(
      recognizePortfolioChatMessage("quanto tenho", [
        { id: "travel", name: "Viagem" },
      ]),
    ).toEqual({
      intent: "objective-value",
      objectiveId: null,
      objectiveAmbiguous: false,
    });
    expect(
      recognizePortfolioChatMessage("quanto falta para viajar", objectives),
    ).toEqual({
      intent: "objective-gap",
      objectiveId: null,
      objectiveAmbiguous: false,
    });
    expect(
      recognizePortfolioChatMessage(
        "qual é o melhor investimento?",
        objectives,
      ),
    ).toBeNull();
    expect(
      recognizePortfolioChatMessage("Quero ver o total?", objectives),
    ).toBeNull();
    expect(
      recognizePortfolioChatMessage("Quando foi o último aporte?", objectives),
    ).toBeNull();
    expect(
      recognizePortfolioChatMessage(
        "quanto tenho e quanto falta para a viagem",
        objectives,
      ),
    ).toBeNull();
    expect(
      recognizePortfolioChatMessage(
        "Quanto vou aportar na Viagem?",
        objectives,
      ),
    ).toBeNull();
    expect(
      recognizePortfolioChatMessage(
        "Quero simular o patrimônio total da carteira e quanto falta para Viagem",
        objectives,
      ),
    ).toBeNull();
    expect(recognizePortfolioChatMessage("   ", objectives)).toBeNull();
  });

  it("recognizes normalized questions and leaves custom names for user selection", () => {
    expect(
      recognizePortfolioChatMessage(
        "  QUANTO PRETENDO APORTAR POR MÊS NA CASA NOVA?!  ",
        objectives,
      ),
    ).toEqual({
      intent: "monthly-planned-contribution",
      objectiveId: "house",
      objectiveAmbiguous: false,
    });
    expect(
      recognizePortfolioChatMessage(
        "Qual o patrimônio TOTAL da carteira?",
        objectives,
      ),
    ).toEqual({
      intent: "portfolio-total",
      objectiveId: null,
      objectiveAmbiguous: false,
    });
  });

  it("keeps total-sounding questions with an explicit objective reference scoped to goals", () => {
    expect(
      recognizePortfolioChatMessage(
        "Quanto tenho no total no objetivo Viagem?",
        objectives,
      ),
    ).toEqual({
      intent: "objective-value",
      objectiveId: "travel",
      objectiveAmbiguous: false,
    });
    expect(
      recognizePortfolioChatMessage(
        "Quanto vale o patrimônio da Viagem?",
        objectives,
      ),
    ).toEqual({
      intent: "objective-value",
      objectiveId: "travel",
      objectiveAmbiguous: false,
    });
    expect(
      recognizePortfolioChatMessage(
        "Qual patrimônio total da Viagem?",
        objectives,
      ),
    ).toEqual({
      intent: "objective-value",
      objectiveId: "travel",
      objectiveAmbiguous: false,
    });
  });

  it("keeps explicitly portfolio-wide wording global even with a custom goal name", () => {
    expect(
      recognizePortfolioChatMessage(
        "Qual é o patrimônio total da carteira, incluindo Viagem?",
        objectives,
      ),
    ).toEqual({
      intent: "portfolio-total",
      objectiveId: null,
      objectiveAmbiguous: false,
    });
  });

  it("does not infer a goal from a custom label inside a portfolio-wide question", () => {
    expect(
      recognizePortfolioChatMessage(
        "Qual o valor da carteira e qual o valor da Viagem?",
        objectives,
      ),
    ).toEqual({
      intent: "portfolio-total",
      objectiveId: null,
      objectiveAmbiguous: false,
    });
  });

  it("ranks only supported intents that match useful clues, deterministically", () => {
    expect(rankPortfolioChatIntentSuggestions("meu saldo")).toEqual([
      "objective-value",
    ]);
    expect(
      rankPortfolioChatIntentSuggestions(
        "Quanto tenho na minha conta corrente?",
      ),
    ).toEqual(["portfolio-total"]);
    expect(
      rankPortfolioChatIntentSuggestions(
        "Qual é o saldo da conta bancária agora?",
      ),
    ).toEqual(["portfolio-total"]);
    expect(
      rankPortfolioChatIntentSuggestions("patrimônio e objetivo", 3),
    ).toEqual(["portfolio-total", "objective-value"]);
    expect(rankPortfolioChatIntentSuggestions("melhor investimento?")).toEqual(
      [],
    );
    expect(rankPortfolioChatIntentSuggestions("", 3)).toEqual([]);
    expect(rankPortfolioChatIntentSuggestions("saldo", 0)).toEqual([]);
  });
});

describe("leitura de perguntas em português do dia a dia", () => {
  it.each([
    "Quanto a minha reserva de emergência tá rendendo por dia?",
    "Quanto pinga por mês na minha caixinha de emergência?",
    "Meu dinheiro pra emergência cresce quanto por mês?",
    "Que juros meu fundo de emergência tá dando?",
    "O pé de meia pra emergência rendeu quanto?",
  ])(
    "recognizes reserve yield without assuming a contract rate: %s",
    (message) => {
      expect(recognizePortfolioChatMessage(message)).toMatchObject({
        intent: "reserve-yield",
      });
      expect(
        recognizePortfolioChatMessage(message)?.cdiPercentage,
      ).toBeUndefined();
    },
  );

  it.each([
    "Compare minhas despesas de novembro de 2026 com outubro de 2026.",
    "Gastei mais em 2026-11 do que em 2026-10?",
    "De outubro para novembro de 2026, as saídas aumentaram?",
  ])("interprets equivalent periods: %s", (message) => {
    if (message.startsWith("De outubro"))
      message = message.replace("outubro", "outubro de 2026");
    expect(recognizePortfolioChatMessage(message)).toMatchObject({
      intent: "finance-compare",
      month: "2026-11",
      compareMonth: "2026-10",
    });
  });

  it.each([
    ["Quais metas estão sem saldo?", "missing"],
    ["Que objetivos estão desatualizados?", "oldest"],
    ["Quais metas tão quase lá?", "progress"],
    ["Quais objetivos estão mais perto de completar?", "progress"],
  ])("interprets objective review: %s", (message, review) => {
    expect(recognizePortfolioChatMessage(message)).toMatchObject({
      intent: "objective-review",
      review,
    });
  });

  it("asks for a choice for two competing requests and retains the original details", () => {
    const message =
      "Quanto pinga na reserva a 105,5% do CDI e eu gastei mais esse mês?";
    expect(recognizePortfolioChatMessage(message)).toBeNull();
    const options = rankPortfolioChatIntentSuggestions(message);
    expect(options).toEqual(["reserve-yield", "finance-compare"]);
    expect(
      resolvePortfolioChatSuggestionReply("isso", options),
    ).toBeUndefined();
    expect(resolvePortfolioChatSuggestionReply("a primeira", options)).toBe(
      "reserve-yield",
    );
    expect(resolvePortfolioChatSuggestionReply("segunda opção", options)).toBe(
      "finance-compare",
    );
    expect(resolvePortfolioChatSuggestionReply("isso", ["reserve-yield"])).toBe(
      "reserve-yield",
    );
    expect(
      resolvePortfolioChatDomainFromSuggestion(message, "reserve-yield")
        ?.cdiPercentage,
    ).toBe(105.5);
    expect(parsePortfolioChatCdiPercentage("rende 102,5% do CDI")).toBe(102.5);
    expect(
      parsePortfolioChatCdiPercentage("voltei a ganhar 10% na poupança"),
    ).toBeUndefined();
  });
});

describe("concentração da carteira e conciliação", () => {
  it.each([
    ["Onde meu dinheiro tá mais concentrado?", "asset", undefined],
    ["Quais são os 3 ativos de maior peso na carteira?", "asset", 3],
    ["Distribuição da carteira por classe", "class", undefined],
    [
      "Como tá a alocação dos investimentos por subclasse?",
      "subclass",
      undefined,
    ],
    ["Qual percentual da carteira tá fora do Brasil?", "geography", undefined],
  ])(
    "reads equivalent or parameterized concentration requests: %s",
    (question, dimension, limit) => {
      expect(recognizePortfolioChatMessage(question)).toMatchObject({
        intent: "portfolio-concentration",
        dimension,
      });
      expect(recognizePortfolioChatMessage(question)?.limit).toEqual(limit);
    },
  );

  it.each([
    ["Quais compras ainda não bateram com a B3?", "pending", undefined],
    ["Tem pendência da B3 em PETR4?", "pending", "PETR4"],
    ["Quais vendas já foram conciliadas?", "confirmed", undefined],
    ["Como tá a conciliação das operações?", "summary", undefined],
    ["Quais compras da B3 ficaram de fora?", "pending", undefined],
  ])(
    "reads reconciliation without altering links: %s",
    (question, reconciliationMode, assetQuery) => {
      const match = recognizePortfolioChatMessage(question);
      expect(match).toMatchObject({
        intent: "reconciliation-status",
        reconciliationMode,
      });
      expect(match?.assetQuery).toEqual(assetQuery);
    },
  );

  it("retains a request for only buys or sells, without filtering a request for both", () => {
    expect(
      recognizePortfolioChatMessage("Quais compras ainda não bateram com a B3?")
        ?.reconciliationSide,
    ).toBe("BUY");
    expect(
      recognizePortfolioChatMessage("Quais vendas já foram conciliadas?")
        ?.reconciliationSide,
    ).toBe("SELL");
    expect(
      recognizePortfolioChatMessage("Conciliação das compras e vendas")
        ?.reconciliationSide,
    ).toBeUndefined();
  });

  it("does not silently substitute the current status for a historical period", () => {
    expect(
      recognizePortfolioChatMessage(
        "Quais compras não bateram com a B3 no mês passado?",
      ),
    ).toMatchObject({
      intent: "reconciliation-status",
      reconciliationClarification: "historical",
    });
  });

  it("does not interpret an unlink command as a read query", () => {
    expect(
      recognizePortfolioChatMessage("Desvincule a compra conciliada na B3")
        ?.intent,
    ).not.toBe("reconciliation-status");
  });
});

describe("datas e limites conversacionais", () => {
  it("resolves named and relative months across years in São Paulo", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-03-10T12:00:00Z"));
      expect(
        recognizePortfolioChatMessage(
          "Compare despesas de fevereiro com dezembro",
        ),
      ).toMatchObject({ month: "2026-02", compareMonth: "2025-12" });
      expect(
        recognizePortfolioChatMessage("Meus gastos mudaram no mês anterior?"),
      ).toMatchObject({ month: "2026-02" });
      expect(
        recognizePortfolioChatMessage("Gastei mais de janeiro pra março?"),
      ).toMatchObject({ month: "2026-03", compareMonth: "2026-01" });
      expect(
        recognizePortfolioChatMessage("Compare meus gastos mensais"),
      ).toMatchObject({ intent: "finance-compare" });
    } finally {
      vi.useRealTimers();
    }
  });
  it("does not interpret a nonpositive CDI percentage as a contracted rate", () => {
    expect(parsePortfolioChatCdiPercentage("0% do CDI")).toBeUndefined();
    expect(parsePortfolioChatCdiPercentage("1001% do CDI")).toBeUndefined();
  });
  it("distinguishes history, multiple requested tickers, and unqualified B3 imports", () => {
    expect(
      recognizePortfolioChatMessage(
        "Onde meu dinheiro tava concentrado em novembro de 2026?",
      ),
    ).toMatchObject({ requiresHistoricalConcentration: true });
    expect(
      recognizePortfolioChatMessage(
        "Onde meu dinheiro tava concentrado ontem?",
      ),
    ).toMatchObject({ requiresHistoricalConcentration: true });
    expect(
      recognizePortfolioChatMessage(
        "Quais pendências de PETR4 e VALE3 na conciliação?",
      ),
    ).toMatchObject({ reconciliationClarification: "multiple_assets" });
    expect(
      recognizePortfolioChatMessage("Que operações da B3 já bateram?"),
    ).toMatchObject({ reconciliationMode: "confirmed" });
    expect(recognizePortfolioChatMessage("Negociações da B3")?.intent).not.toBe(
      "reconciliation-status",
    );
    expect(
      recognizePortfolioChatMessage("Mostra top 20 ativos por peso")?.limit,
    ).toBe(10);
  });
});

describe("natural spending follow-ups", () => {
  const now = new Date("2026-12-03T18:00:00Z");
  const context = { month: "2026-12", compareMonth: "2026-11" };

  it.each([
    "Quanto gastei este mês?",
    "Me diz quanto que eu gastei nesse mês.",
    "Qual foi o total das despesas em novembro de 2026?",
    "Meus gastos em 2026-11",
    "Quanto gastei?",
  ])("recognizes a standalone monthly total: %s", (question) => {
    expect(recognizePortfolioChatMessage(question)).toMatchObject({
      intent: "finance-compare",
      financeView: "expenses",
    });
  });

  it.each([
    "Quanto gastei no cartão?",
    "Quanto gastei ontem?",
    "Quanto gastei em alimentação este mês?",
  ])("does not pretend to support a narrower scope: %s", (question) => {
    expect(recognizePortfolioChatMessage(question)).toBeNull();
  });

  it.each([
    ["E no passado?", "2026-11"],
    ["E no mês anterior?", "2026-11"],
    ["E no mês retrasado?", "2026-10"],
    ["E em outubro de 2026?", "2026-10"],
    ["E em 2026-11?", "2026-11"],
  ])("keeps the active month as comparison for %s", (question, month) => {
    expect(
      resolvePortfolioChatFinanceFollowup(question, context, now),
    ).toMatchObject({
      intent: "finance-compare",
      month,
      compareMonth: "2026-12",
      financeView: "expenses",
    });
  });

  it("handles crossing years and avoids comparing a month to itself", () => {
    expect(
      resolvePortfolioChatFinanceFollowup(
        "E no anterior?",
        { month: "2026-01" },
        now,
      ),
    ).toMatchObject({
      month: "2025-12",
      compareMonth: "2026-01",
    });
    expect(
      resolvePortfolioChatFinanceFollowup("E neste mês?", context, now),
    ).not.toHaveProperty("compareMonth");
  });

  it.each([
    "O que mais pesou nessa diferença?",
    "Quais categorias mais pesaram?",
    "Por que gastei mais?",
  ])("explains the same comparison for %s", (question) => {
    expect(
      resolvePortfolioChatFinanceFollowup(question, context, now),
    ).toMatchObject({
      ...context,
      financeView: "expense-drivers",
    });
    expect(resolvePortfolioChatFinanceFollowup(question, null, now)).toBeNull();
  });

  it("lets a new topic take precedence", () => {
    expect(
      resolvePortfolioChatFinanceFollowup(
        "E a reserva de emergência no mês passado?",
        context,
        now,
      ),
    ).toBeNull();
    expect(
      resolvePortfolioChatFinanceFollowup(
        "E em janeiro e fevereiro?",
        context,
        now,
      ),
    ).toBeNull();
  });
});

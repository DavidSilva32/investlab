import {
  explicitChatMonths,
  normalizePortfolioChatText,
} from "@/lib/portfolio-chat-intent";

export type PortfolioChatLeftoverView =
  "recorded" | "bank-balance" | "projected";

export type PortfolioChatLeftoverContext = {
  month?: string;
  accountScope?: string;
  view?: PortfolioChatLeftoverView;
};

type LeftoverRequest = PortfolioChatLeftoverContext & {
  unsupportedPeriod: boolean;
};

const leftover =
  /\b(sobr(?:ou|a|am|aria|ara|ar)|ficou (?:de )?sobra|rest(?:ou|a|aria|ara))\b/;
const recorded =
  /\b(?:resultado (?:liquido|registrado|realizado|do mes)|(?:entradas?|receitas?) (?:menos|e) (?:saidas?|despesas?)|o que (?:entrou e saiu|ja foi registrado)|(?:lancamentos|valores) (?:registrados|realizados))\b/;
const bankBalance =
  /\b(?:saldo (?:bancario|real|disponivel|da (?:minha )?conta|em conta|na (?:minha )?conta|no banco)|(?:quanto (?:eu )?(?:tenho|tem)(?: disponivel)?|dinheiro (?:que (?:eu )?tenho )?disponivel) (?:na (?:minha )?conta|no banco))\b/;
const projected =
  /\b(?:sobra (?:prevista|projetada|estimada)|projecao|simulacao|(?:vai|deve|pode) sobrar|sobr(?:aria|ara)|quanto (?:eu )?posso (?:planejar|investir|aportar|guardar|separar))\b/;
const leftoverPurpose =
  /\b(?:(?:para|pra) (?:planejar|investir|aportar|guardar|separar)|(?:ate|no) (?:o )?fim do mes)\b/;
const nonFinance =
  /\b(?:reserva|metas?|objetivos?|carteira|cdbs?|ativos?|acoes|rendimentos?)\b/;
const account =
  /\b(?:[dn]a (?:minha )?conta|conta(?= (?:do|da|de) ))(?: (?:do|da|de))?(?=\s|$)(?: ((?!(?:e|em|[dn]o mes|n?esse mes|n?este mes|ate|p(?:a)?ra)\b)[\w -]{1,70}?))?(?= (?:e\b|em\b|[dn]o mes\b|n?esse mes\b|n?este mes\b|ate\b|p(?:a)?ra\b)|$)/;
const accountBank =
  /\b(?:no|na|do|da) ((?:banco )?(?:nubank|itau|bradesco|santander|inter|banco do brasil|caixa|c6(?: bank)?|picpay|mercado pago|btg(?: pactual)?|sicredi|sicoob|neon|next|pagbank|xp))\b/;
const general = /\b(?:no geral|geral|todas as (?:minhas )?contas)\b/;
const unsupportedPeriod =
  /\b(?:ontem|anteontem|hoje|semanas?|trimestre|semestre|quinzena|ultimos? \d+ (?:dias|meses)|(?:este|esse|neste|nesse|no|do) ano|ano passado|dia \d{1,2})\b/;
const periodReply =
  /^(?:e )?(?:(?:em|no|de|do) )?(?:(?:mes )?(?:passado|anterior|retrasado|atual)|(?:n?este|n?esse) mes|(?:janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)(?: (?:de )?20\d{2})?|20\d{2} (?:0[1-9]|1[0-2]))$/;

const clarificationChoices: Record<string, PortfolioChatLeftoverView> = {
  "1": "recorded",
  "opcao 1": "recorded",
  resultado: "recorded",
  realizado: "recorded",
  "2": "bank-balance",
  "opcao 2": "bank-balance",
  saldo: "bank-balance",
  banco: "bank-balance",
  "3": "projected",
  "opcao 3": "projected",
  planejamento: "projected",
  previsao: "projected",
};

function relativeMonth(month: string, offset: number) {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

function accountFromText(text: string) {
  const bankName = accountBank.exec(text)?.[1];
  if (bankName) return bankName;
  const scope = account.exec(text);
  return scope ? (scope[1] ?? "conta mencionada").trim() : undefined;
}

export function resolvePortfolioChatLeftover(
  message: string,
  previous: PortfolioChatLeftoverContext | null,
  now = new Date(),
): LeftoverRequest | null {
  const text = normalizePortfolioChatText(message);
  const isLeftover = leftover.test(text);
  const views = {
    recorded: recorded.test(text),
    projected:
      projected.test(text) || (isLeftover && leftoverPurpose.test(text)),
    bankBalance: bankBalance.test(text),
  };
  const matches = (Object.keys(views) as Array<keyof typeof views>).filter(
    (key) => views[key],
  );
  const explicitView =
    matches.length === 1
      ? matches[0] === "bankBalance"
        ? "bank-balance"
        : matches[0]
      : undefined;
  const choice = previous ? clarificationChoices[text] : undefined;
  const scope = accountFromText(text);
  const generalScope = general.test(text);
  const isPeriodReply = previous !== null && periodReply.test(text);
  const isScopeReply =
    previous !== null &&
    (generalScope ||
      (scope !== undefined && /^(?:e )?(?:[dn][oa]|conta)\b/.test(text)));
  const isFollowup =
    previous !== null &&
    (choice || isPeriodReply || isScopeReply || explicitView !== undefined);
  if (
    nonFinance.test(text) ||
    (!isLeftover && !matches.length && !isFollowup)
  ) {
    return null;
  }
  if (
    isLeftover &&
    !previous &&
    !/\b(?:quanto|qual|que valor|que dinheiro|me (?:fala|diz|mostra)|sobra|resta)\b/.test(
      text,
    ) &&
    !matches.length
  ) {
    return null;
  }

  const months = explicitChatMonths(message, now);
  const offset =
    previous?.month && isPeriodReply
      ? text.endsWith("retrasado")
        ? -2
        : /(?:passado|anterior)$/.test(text)
          ? -1
          : 0
      : 0;
  const month =
    offset && previous?.month
      ? relativeMonth(previous.month, offset)
      : (months[0] ?? previous?.month);

  return {
    month,
    accountScope: generalScope ? undefined : (scope ?? previous?.accountScope),
    view:
      explicitView ??
      choice ??
      (matches.length === 0 && (isPeriodReply || isScopeReply)
        ? previous?.view
        : undefined),
    // A bank balance on a specific date is unsupported regardless of the date.
    unsupportedPeriod:
      explicitView !== "bank-balance" &&
      (months.length > 1 || unsupportedPeriod.test(text)),
  };
}

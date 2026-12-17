import {
  explicitChatMonths,
  normalizePortfolioChatText,
  type PortfolioChatMatch,
} from "@/lib/portfolio-chat-intent";

export type PortfolioChatInsightMatch = Omit<PortfolioChatMatch, "intent"> & {
  intent: "reserve-status" | "finance-summary";
};

type Insight = { match: PortfolioChatInsightMatch } | { clarification: string };

const reserveQuestion =
  /^(?:(?:como (?:esta|ta|anda|vai)|qual (?:e )?(?:o progresso|a situacao|a cobertura) (?:de|da)|quanto falta (?:para|pra) (?:chegar a|atingir|completar|bater) a meta (?:de|da)|quantos meses(?: de (?:despesas|gastos))?(?: cobre)?|por quantos meses) (?:a |minha |a minha )?reserva(?: de emergencia)?(?: (?:cobre|dura))?|(?:a |minha |a minha )?reserva(?: de emergencia)? (?:ja )?(?:atingiu|bateu|chegou) (?:a|na) meta|(?:a |minha |a minha )?reserva(?: de emergencia)? cobre quantos meses(?: de (?:despesas|gastos))?)$/;

const financeQuestion =
  /^(?:(?:me (?:mostra|mostre|da) )?(?:um |o )?resumo(?: financeiro| de financas|(?= (?:do|deste|desse) mes))|como (?:foram|estao|andam) (?:as |minhas |as minhas )?financas|quanto (?:eu )?recebi e gastei)(?: |$)/;
const singleMonthSuffix =
  /^(?:(?:em |de |do |no |neste |nesse )?(?:mes(?: atual| passado| anterior| retrasado)?|(?:e|de)ste mes|(?:e|de)sse mes|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|20\d{2} (?:0[1-9]|1[0-2]))(?: (?:de )?20\d{2})?)?$/;

export function resolvePortfolioChatInsight(
  message: string,
): Insight | undefined {
  const text = normalizePortfolioChatText(message);
  const base = { objectiveId: null, objectiveAmbiguous: false };
  if (reserveQuestion.test(text)) {
    return { match: { ...base, intent: "reserve-status" } };
  }

  const prefix = text.match(financeQuestion);
  if (!prefix) return undefined;
  const period = text.slice(prefix[0].length).trim();
  const months = explicitChatMonths(message);
  if (!singleMonthSuffix.test(period) || months.length > 1) {
    return {
      clarification:
        "Posso resumir um mês por vez no InvestLab, sem separar por banco. Qual mês? Por exemplo: “Resumo financeiro de novembro de 2026”.",
    };
  }
  return { match: { ...base, intent: "finance-summary", month: months[0] } };
}

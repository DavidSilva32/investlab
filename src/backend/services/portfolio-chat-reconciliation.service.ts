import { ApplicationError } from "@/backend/errors/application-error";
import { importService } from "@/backend/services/import.service";
import { getDataOwnerId } from "@/infrastructure/auth/data-owner-context";
import { normalizePortfolioChatText } from "@/lib/portfolio-chat-intent";

type ReconciliationSummary = Awaited<
  ReturnType<typeof importService.reconciliationSummary>
>;
type Trade = ReconciliationSummary["confirmed"][number]["trade"];
type Pair = Pick<
  ReconciliationSummary["confirmed"][number],
  "tradeId" | "trade" | "movement"
>;

export type PortfolioChatReconciliationInput = {
  mode: "summary" | "pending" | "confirmed";
  assetQuery?: string;
  side?: "BUY" | "SELL";
};

const detailLimit = 8;
const coverage =
  "A consulta cruza negociações e movimentações importadas no InvestLab. Não comprova o histórico completo da B3 nem verifica vínculos entre posições manuais e posições importadas.";
const matchingLimits =
  "Sugestões não são vínculos confirmados. A data esperada de liquidação considera D+2 sem calendário oficial de feriados; um item sem par pode depender de mais dados ou de revisão.";

const displayDate = (date: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? date.split("-").reverse().join("/")
    : "data não informada";

function describeTrade(trade: Trade) {
  return `${trade.ticker ?? trade.originalTicker ?? trade.product} · ${trade.side === "BUY" ? "compra" : "venda"} de ${displayDate(trade.date)}`;
}

function nameMatches(name: string, query: string) {
  const normalized = normalizePortfolioChatText(name);
  return ` ${normalized} `.includes(` ${query} `);
}

function matchesAsset(
  asset: Pick<Trade, "ticker" | "originalTicker" | "product">,
  query: string,
) {
  const ticker = [asset.ticker, asset.originalTicker].some(
    (code) => code && normalizePortfolioChatText(code) === query,
  );
  return ticker || nameMatches(asset.product, query);
}

function matchesPair(pair: Pair, query: string) {
  return matchesAsset(pair.trade, query) || matchesAsset(pair.movement, query);
}

type Detail = { date: string; text: string };
const detail = (trade: Trade, description: string): Detail => ({
  date: trade.date,
  text: `• ${describeTrade(trade)}: ${description}`,
});

function formatSummary(
  summary: ReconciliationSummary,
  { mode, assetQuery, side }: PortfolioChatReconciliationInput,
) {
  const query = assetQuery ? normalizePortfolioChatText(assetQuery) : "";
  if (assetQuery !== undefined && !query) {
    return "Informe o código ou o nome do ativo para consultar a conciliação da B3.";
  }
  const tradeMatchesSide = (trade: Trade) => !side || trade.side === side;
  const pairMatches = (pair: Pair) =>
    tradeMatchesSide(pair.trade) && (!query || matchesPair(pair, query));
  const sideLabel = side === "BUY" ? "Recorte: compras." : "Recorte: vendas.";
  const confirmed = summary.confirmed.filter(pairMatches);
  const candidates = summary.candidates.filter(pairMatches);
  const ambiguous = summary.ambiguous.filter((item) =>
    item.pairs.some(pairMatches),
  );
  const separated = summary.separated.filter(pairMatches);

  // The source also labels intentionally separated-only trades as unmatched.
  // Keep those decisions visible without counting them as pending.
  const tradesWithSeparations = new Set(
    summary.separated.map((pair) => pair.tradeId),
  );
  const unmatched = summary.unmatched.filter(
    ({ trade, tradeId }) =>
      tradeMatchesSide(trade) &&
      !tradesWithSeparations.has(tradeId) &&
      (!query || matchesAsset(trade, query)),
  );

  const matchedData =
    confirmed.length +
    candidates.length +
    ambiguous.length +
    unmatched.length +
    separated.length;
  if (matchedData === 0) {
    return [
      query
        ? `Não encontrei negociações ou pares de conciliação importados para “${assetQuery?.trim()}”.`
        : "Ainda não encontrei negociações importadas para consultar nesta conciliação.",
      ...(side ? [sideLabel] : []),
      coverage,
    ].join("\n");
  }

  const heading = query
    ? `Conciliação B3 para “${assetQuery?.trim()}”:`
    : "Conciliação das negociações importadas da B3:";
  const lines = [heading];
  if (side) lines.push(sideLabel);
  const details: Detail[] = [];
  if (mode !== "pending") {
    lines.push(`• Vínculos confirmados: ${confirmed.length}.`);
    details.push(
      ...confirmed.map((pair) =>
        detail(
          pair.trade,
          `vínculo confirmado com a movimentação de ${displayDate(pair.movement.date)}.`,
        ),
      ),
    );
  }

  if (mode !== "confirmed") {
    lines.push(
      `• Sugestões aguardando revisão: ${candidates.length}.`,
      `• Negociações com mais de uma correspondência ou conflito: ${ambiguous.length}.`,
      `• Negociações sem liquidação compatível encontrada: ${unmatched.length}.`,
      `• Pares mantidos separados por decisão: ${separated.length}.`,
    );
    details.push(
      ...candidates.map((pair) =>
        detail(
          pair.trade,
          `sugestão de vínculo com a movimentação de ${displayDate(pair.movement.date)}.`,
        ),
      ),
      ...ambiguous.map(({ pairs, movementIds }) =>
        detail(
          pairs[0]!.trade,
          `correspondência ambígua (${movementIds.length} movimentação(ões) possível(is); pode haver disputa com outra negociação).`,
        ),
      ),
      ...unmatched.map(({ trade, reason }) => detail(trade, reason)),
      ...separated.map((pair) =>
        detail(
          pair.trade,
          `par mantido separado da movimentação de ${displayDate(pair.movement.date)}.`,
        ),
      ),
    );
  }

  if (details.length > 0) {
    lines.push(
      "",
      ...details
        .sort((left, right) => right.date.localeCompare(left.date))
        .slice(0, detailLimit)
        .map(({ text }) => text),
    );
  }
  if (details.length > detailLimit) {
    lines.push(
      `Mostrando ${detailLimit} de ${details.length} registros desse recorte.`,
    );
  }
  if (mode !== "confirmed") lines.push("", matchingLimits);
  lines.push(coverage);
  return lines.join("\n");
}

export class PortfolioChatReconciliationService {
  async answer(input: PortfolioChatReconciliationInput, requestId: string) {
    if (!getDataOwnerId()) {
      throw new ApplicationError("Não autenticado.", 401);
    }
    const summary = await importService.reconciliationSummary(requestId);
    return { message: formatSummary(summary, input) };
  }
}

export const portfolioChatReconciliationService =
  new PortfolioChatReconciliationService();

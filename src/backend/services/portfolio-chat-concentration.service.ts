import { ApplicationError } from "@/backend/errors/application-error";
import { portfolioAllocationService } from "@/backend/services/portfolio-allocation.service";
import { getDataOwnerId } from "@/infrastructure/auth/data-owner-context";
import {
  getPortfolioConcentration,
  type PortfolioConcentrationPosition,
} from "@/lib/portfolio-concentration";
import {
  decimalToCents,
  formatCurrencyCents,
  resolvePositionMoney,
  type PortfolioMoneySource,
} from "@/lib/portfolio-money";

const dimensions = {
  asset: { key: "asset", label: "ativo" },
  class: { key: "assetClass", label: "classe" },
  subclass: { key: "subClass", label: "subclasse" },
  geography: { key: "geography", label: "geografia" },
} as const;

export type PortfolioChatConcentrationInput = {
  dimension: keyof typeof dimensions;
  limit?: number;
};

const maximumGroups = 10;
const percentageFormatter = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const shortDate = (date: string) => date.split("-").reverse().join("/");

export class PortfolioChatConcentrationService {
  async answer(input: PortfolioChatConcentrationInput, requestId: string) {
    if (!getDataOwnerId()) throw new ApplicationError("Não autenticado.", 401);
    const limit = input.limit ?? 5;
    if (!Number.isInteger(limit) || limit < 1 || limit > maximumGroups) {
      throw new ApplicationError("Informe entre 1 e 10 grupos.", 400);
    }
    const dimension = dimensions[input.dimension];

    const positions: Array<
      PortfolioConcentrationPosition & {
        canonicalValueSource?: PortfolioMoneySource;
      }
    > = await portfolioAllocationService.getAllocation(requestId);
    if (positions.length === 0) {
      return { message: "Não encontrei posições na sua carteira atual." };
    }
    const concentration = getPortfolioConcentration(positions, dimension.key);
    if (concentration.valuedPositions === 0) {
      return {
        message:
          "Há posições na carteira, mas nenhuma tem valor conhecido em reais. Não dá para calcular a concentração com os dados disponíveis.",
      };
    }

    const knownCents = BigInt(concentration.totalValueCents);
    let hasNegative = false;
    let undatedCount = 0;
    let estimatedCount = 0;
    for (const position of positions) {
      const cents =
        position.canonicalValueCents === undefined
          ? resolvePositionMoney(position).cents
          : position.canonicalValueCents === null
            ? null
            : BigInt(position.canonicalValueCents);
      if (cents === null) continue;
      if (cents < 0n) hasNegative = true;
      if (position.canonicalValueSource === "CDB_ESTIMATE") estimatedCount += 1;
      const valueDate =
        position.estimatedValueCents != null || position.estimatedValue != null
          ? (position.estimatedThrough ?? position.referenceDate)
          : position.referenceDate;
      if (!valueDate) undatedCount += 1;
    }

    const showShare = knownCents > 0n && !hasNegative;
    const lines = [
      `Concentração por ${dimension.label}: ${formatCurrencyCents(knownCents)} em valores conhecidos (${concentration.valuedPositions} de ${positions.length} posições).`,
      ...concentration.groups.slice(0, limit).map((group) => {
        const label = group.label.replace(/\s+/g, " ").trim().slice(0, 160);
        const percent = showShare
          ? ` (${percentageFormatter.format(group.percentage)}% do valor conhecido)`
          : "";
        return `• ${label}: ${formatCurrencyCents(decimalToCents(group.value))}${percent}.`;
      }),
    ];
    if (concentration.groups.length > limit) {
      lines.push(
        `Mostrando ${limit} de ${concentration.groups.length} grupos.`,
      );
    }
    if (concentration.unvaluedPositions > 0) {
      lines.push(
        `Posições sem valor conhecido em reais, fora do cálculo: ${concentration.unvaluedPositions}.`,
      );
    }
    if (concentration.unclassifiedPositions > 0) {
      lines.push(
        `Posições com valor, mas sem identificação de ${dimension.label}: ${concentration.unclassifiedPositions}; permanecem no total conhecido.`,
      );
    }
    if (estimatedCount > 0) {
      lines.push(
        `Posições com valor estimado pelo CDI incluídas no cálculo: ${estimatedCount}.`,
      );
    }
    if (!showShare) {
      lines.push(
        hasNegative
          ? "Percentuais não exibidos porque há posições com valores negativos."
          : "Percentuais não exibidos porque o total conhecido não é positivo.",
      );
    }
    const dates = concentration.referenceDates;
    if (dates.length === 1) {
      lines.push(`Data de referência conhecida: ${shortDate(dates[0])}.`);
    } else if (dates.length > 1) {
      lines.push(
        `As referências de valor e câmbio variam de ${shortDate(dates[0])} a ${shortDate(dates[dates.length - 1])}.`,
      );
    }
    if (undatedCount > 0) {
      lines.push(`Posições valoradas sem data de referência: ${undatedCount}.`);
    }
    return { message: lines.join("\n") };
  }
}

export const portfolioChatConcentrationService =
  new PortfolioChatConcentrationService();

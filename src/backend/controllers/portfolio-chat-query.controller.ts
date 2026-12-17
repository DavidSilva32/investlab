import { z } from "zod";
import { ApplicationError } from "@/backend/errors/application-error";
import { portfolioChatConcentrationService } from "@/backend/services/portfolio-chat-concentration.service";
import { portfolioChatReconciliationService } from "@/backend/services/portfolio-chat-reconciliation.service";
import { emergencyReserveService } from "@/backend/services/emergency-reserve.service";
import { emergencyReserveYieldService } from "@/backend/services/emergency-reserve-yield.service";
import { financialService } from "@/backend/services/financial.service";
import type { PortfolioChatLeftoverView } from "@/lib/portfolio-chat-leftover";
import { mcpPortfolioToolsService } from "@/backend/services/mcp-portfolio-tools.service";
import {
  portfolioChatQueryService,
  type PortfolioChatQuery,
} from "@/backend/services/portfolio-chat-query.service";
import { getDataOwnerId } from "@/infrastructure/auth/data-owner-context";
import { logger } from "@/infrastructure/logging/logger";
import { decimalToCents, formatCurrencyCents } from "@/lib/portfolio-money";
import {
  defaultReserveCdiPercentage,
  type ReserveYieldDisplay,
} from "@/lib/reserve-yield-display";

const monthSchema = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);
const requestSchema = z.union([
  z.object({ intent: z.literal("reserve-status") }).strict(),
  z
    .object({
      intent: z.literal("finance-summary"),
      month: monthSchema.optional(),
    })
    .strict(),
  z
    .object({
      intent: z.enum(["asset-value", "asset-class-value", "asset-list"]),
      query: z.string().trim().min(1).max(120).optional(),
      assetClassId: z
        .enum([
          "fixed_income",
          "brazilian_equities",
          "international_etfs",
          "fiis",
        ])
        .optional(),
    })
    .superRefine((value, context) => {
      if (value.intent === "asset-value" && !value.query) {
        context.addIssue({
          code: "custom",
          path: ["query"],
          message: "Informe o ativo.",
        });
      }
      if (value.intent !== "asset-value" && !value.assetClassId) {
        context.addIssue({
          code: "custom",
          path: ["assetClassId"],
          message: "Informe a classe.",
        });
      }
    }),
  z.object({
    intent: z.literal("reserve-yield"),
    cdiPercentage: z.number().finite().positive().max(1_000).optional(),
    month: monthSchema.optional(),
  }),
  z.object({
    intent: z.literal("finance-compare"),
    month: monthSchema.optional(),
    compareMonth: monthSchema.optional(),
    financeView: z.enum(["expenses", "expense-drivers"]).optional(),
  }),
  z.object({
    intent: z.literal("finance-leftover"),
    month: monthSchema.optional(),
    accountScope: z.string().trim().min(1).max(100).optional(),
    leftoverView: z.enum(["recorded", "bank-balance", "projected"]),
  }),
  z.object({
    intent: z.literal("objective-review"),
    review: z.enum(["missing", "oldest", "progress"]),
  }),
  z.object({
    intent: z.literal("portfolio-concentration"),
    dimension: z.enum(["asset", "class", "subclass", "geography"]),
    limit: z.number().int().min(1).max(10).optional(),
  }),
  z.object({
    intent: z.literal("reconciliation-status"),
    mode: z.enum(["summary", "pending", "confirmed"]),
    side: z.enum(["BUY", "SELL"]).optional(),
    query: z.string().trim().min(1).max(24).optional(),
  }),
]);

const numberFormat = new Intl.NumberFormat("pt-BR", {
  maximumFractionDigits: 6,
});
const monthFormat = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "UTC",
  month: "long",
  year: "numeric",
});

function formatMonth(month: string) {
  return monthFormat.format(new Date(`${month}-01T00:00:00Z`));
}

function displayDate(date: string) {
  return date.split("-").reverse().join("/");
}

function currentMonth() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  })
    .format(new Date())
    .slice(0, 7);
}

function previousMonth(month: string) {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() - 1);
  return date.toISOString().slice(0, 7);
}

function money(value: string | null) {
  const cents = decimalToCents(value);
  return cents === null ? "sem dados" : formatCurrencyCents(cents);
}

function authenticatedOwner() {
  const ownerId = getDataOwnerId();
  if (!ownerId) throw new ApplicationError("Não autenticado.", 401);
  return ownerId;
}

const insightNumber = new Intl.NumberFormat("pt-BR", {
  maximumFractionDigits: 1,
});

async function reserveStatusAnswer(requestId: string) {
  const status = await emergencyReserveService.getSummary(requestId);
  if (!status.hasObservedBalance || status.balanceCents === null)
    return "Ainda não há saldo da reserva registrado. Sem ele, não consigo calcular cobertura, progresso ou quanto falta para a meta.";
  const date = status.balanceDate
    ? ` em ${displayDate(status.balanceDate)}`
    : "";
  const balance = `Saldo da reserva registrado${date}: ${formatCurrencyCents(status.balanceCents)}.`;
  if (status.coveredMonths === null || status.monthlyExpensesCents == null)
    return `${balance} Ainda não há uma base mensal de despesas suficiente para calcular a cobertura em meses.`;

  const coverage = `Cobertura estimada: ${insightNumber.format(status.coveredMonths)} meses, usando a base mensal de ${formatCurrencyCents(status.monthlyExpensesCents)} do InvestLab.`;
  if (
    status.targetValueCents == null ||
    status.differenceCents == null ||
    status.progressPercentage === null
  )
    return `${balance} ${coverage} A meta ainda não está disponível para calcular quanto falta.`;

  const difference = BigInt(status.differenceCents);
  const gap =
    difference > 0n
      ? `Faltam ${formatCurrencyCents(difference)} para a meta.`
      : difference < 0n
        ? `O saldo está ${formatCurrencyCents(-difference)} acima da meta.`
        : "O saldo atingiu a meta.";
  const target = `Meta: ${formatCurrencyCents(status.targetValueCents)}. Progresso: ${insightNumber.format(status.progressPercentage)}%. ${gap}`;
  return `${balance} ${coverage} ${target}`;
}

async function monthlyFinanceSummaryAnswer(ownerId: string, month?: string) {
  const selected = month ?? currentMonth();
  const { summary } = await mcpPortfolioToolsService.getMyFinancialSummary(
    ownerId,
    selected,
  );
  return [
    `Finanças em ${formatMonth(selected)} (valores registrados):`,
    `Entradas realizadas: ${money(summary.income)}.`,
    `Saídas realizadas: ${money(summary.expenses)}.`,
    `Resultado registrado: ${money(summary.periodResult)}.`,
    "Dados podem estar incompletos. “Sem dados” não é zero. O resultado não é saldo bancário e não inclui previsões nem compras de cartão.",
  ].join("\n");
}

function reserveAnswer(
  result: Awaited<ReturnType<typeof emergencyReserveYieldService.getYield>>,
  defaulted: boolean,
) {
  if (result.status === "missing_balance") {
    return "Ainda não tenho um saldo registrado para a sua reserva de emergência. Informe esse saldo no InvestLab para eu poder simular o rendimento.";
  }
  if (result.status === "missing_cdi_percentage") {
    return "Tenho o saldo registrado da sua reserva, mas não sei qual é o percentual contratado. A quanto do CDI ela rende? Se houver aplicações com taxas diferentes, posso simular uma taxa única, mas ela não representa a reserva inteira com exatidão.";
  }
  if (result.status === "missing_cdi_rates") {
    return "Não encontrei dados suficientes do CDI oficial para esse cálculo. Não vou estimar o rendimento usando uma taxa que não consegui confirmar.";
  }

  const lines: string[] = [];
  const balanceDate = result.balanceDate
    ? ` em ${displayDate(result.balanceDate)}`
    : "";
  lines.push(
    `Simulação sobre ${formatCurrencyCents(result.balanceCents)} registrados${balanceDate}, a ${numberFormat.format(result.cdiPercentage!)}% do CDI${defaulted ? " (cenário padrão)" : ""}.`,
  );
  if (result.dailyGrossCents !== null && result.cdiSource.latestDate) {
    const publishedRate = result.cdiSource.latestDailyRatePercent
      ? ` (${numberFormat.format(Number(result.cdiSource.latestDailyRatePercent))}% ao dia)`
      : "";
    lines.push(
      `• Por dia útil: cerca de ${formatCurrencyCents(result.dailyGrossCents)} brutos, com o CDI publicado em ${displayDate(result.cdiSource.latestDate)} pelo Banco Central${publishedRate}.`,
    );
  }
  const month = formatMonth(result.month);
  if (result.monthObservedRateScenarioGrossCents !== null) {
    lines.push(
      `• Em ${month}, com as taxas já publicadas (${result.officialMonthCount} dias): ${formatCurrencyCents(result.monthObservedRateScenarioGrossCents)} brutos nesse cenário.`,
    );
  }
  if (result.monthProjectionGrossCents !== null) {
    const method = result.projectionUsesOnlyLatestRate
      ? "usando o último CDI publicado em todos os dias úteis estimados"
      : "mantendo a taxa mais recente nos dias úteis ainda não publicados";
    lines.push(
      `• Projeção para o mês inteiro: ${formatCurrencyCents(result.monthProjectionGrossCents)} brutos, ${method}.`,
    );
  } else if (result.monthObservedRateScenarioGrossCents === null) {
    lines.push(`• Não há dados suficientes para calcular o total de ${month}.`);
  }
  if (result.todayRateStatus === "weekend") {
    lines.push("Hoje é fim de semana: não há rendimento de CDI neste dia.");
  } else if (result.todayRateStatus === "estimated_market_holiday") {
    lines.push("O calendário da estimativa não conta hoje como dia útil.");
  } else if (result.todayRateStatus === "unpublished") {
    lines.push("O CDI de hoje ainda não foi publicado.");
  } else if (result.todayGrossCents !== null) {
    lines.push(
      `• Hoje, à taxa já publicada: ${formatCurrencyCents(result.todayGrossCents)} brutos nesse cenário.`,
    );
  }
  lines.push(
    "São valores estimados com saldo fixo, sem IR ou IOF. Não representam o valor efetivamente creditado pelo banco.",
  );
  return lines.join("\n");
}

const expenseScope =
  "Só inclui saídas realizadas registradas no InvestLab, sem compras de cartão nem previsões. Um mês em andamento pode estar incompleto.";

async function expenseDrivers(
  ownerId: string,
  selected: string,
  reference: string,
) {
  const [current, previous] = await Promise.all([
    mcpPortfolioToolsService.getMyFinancialSummary(ownerId, selected),
    mcpPortfolioToolsService.getMyFinancialSummary(ownerId, reference),
  ]);
  if (current.summary.expenses === null || previous.summary.expenses === null) {
    return "Não consigo explicar a diferença: faltam registros de despesas realizadas em pelo menos um dos meses. Ausência de registros não é zero.";
  }

  const currentCategories = new Map(
    current.categoryBreakdown.expenses.map((row) => [row.categoryId, row]),
  );
  const previousCategories = new Map(
    previous.categoryBreakdown.expenses.map((row) => [row.categoryId, row]),
  );
  const changes = [
    ...new Set([...currentCategories.keys(), ...previousCategories.keys()]),
  ]
    .flatMap((id) => {
      const left = currentCategories.get(id);
      const right = previousCategories.get(id);
      const difference =
        (decimalToCents(left?.amount ?? null) ?? 0n) -
        (decimalToCents(right?.amount ?? null) ?? 0n);
      return difference === 0n
        ? []
        : [
            {
              name: (left ?? right)!.categoryName,
              difference,
              magnitude: difference < 0n ? -difference : difference,
            },
          ];
    })
    .sort((a, b) =>
      a.magnitude === b.magnitude
        ? a.name.localeCompare(b.name, "pt-BR")
        : a.magnitude > b.magnitude
          ? -1
          : 1,
    );
  const period = `${formatMonth(selected)} × ${formatMonth(reference)}`;
  if (changes.length === 0) {
    return `Não houve variação nos gastos registrados por categoria em ${period}.
${expenseScope}`;
  }
  return [
    `O que mais pesou na diferença dos gastos registrados: ${period}.`,
    ...changes
      .slice(0, 3)
      .map(
        ({ name, difference, magnitude }) =>
          `• ${name}: ${formatCurrencyCents(magnitude)} a ${difference > 0n ? "mais" : "menos"} no mês consultado.`,
      ),
    expenseScope,
  ].join("\n");
}

async function financeAnswer(
  ownerId: string,
  month?: string,
  compareMonth?: string,
  view?: "expenses" | "expense-drivers",
) {
  const selected = month ?? currentMonth();
  const reference = compareMonth ?? previousMonth(selected);
  const financeContext = {
    month: selected,
    compareMonth: view === "expenses" ? compareMonth : reference,
  };
  const answer = (message: string) => ({ message, financeContext });
  if (view === "expense-drivers")
    return answer(await expenseDrivers(ownerId, selected, reference));
  const result = await mcpPortfolioToolsService.getMyFinancialSummary(
    ownerId,
    selected,
    financeContext.compareMonth,
  );
  const comparison = result.comparison;
  if (view === "expenses") {
    const total = result.summary.expenses;
    const detail =
      total === null
        ? `Não há despesas realizadas registradas em ${formatMonth(selected)}. Isso não significa que você não gastou.`
        : `Seus gastos registrados em ${formatMonth(selected)} somam ${money(total)}.`;
    const delta = comparison
      ? `\nEm ${formatMonth(reference)}: ${money(comparison.baseline.expenses)}. Diferença (mês consultado menos referência): ${money(comparison.delta.expenses)}.`
      : "";
    return answer(`${detail}${delta}\n${expenseScope}`);
  }
  if (!comparison) {
    return answer(
      "Não consegui comparar os dois meses com os dados registrados.",
    );
  }

  return answer(
    [
      `Comparação dos lançamentos no InvestLab: ${formatMonth(result.month ?? selected)} × ${formatMonth(comparison.baselineMonth ?? reference)}.`,
      `• Entradas: ${money(result.summary.income)} × ${money(comparison.baseline.income)}; diferença: ${money(comparison.delta.income)}.`,
      `• Saídas: ${money(result.summary.expenses)} × ${money(comparison.baseline.expenses)}; diferença: ${money(comparison.delta.expenses)}.`,
      `• Resultado registrado: ${money(result.summary.periodResult)} × ${money(comparison.baseline.periodResult)}; diferença: ${money(comparison.delta.periodResult)}.`,
      "A diferença é o mês consultado menos o mês de referência. O resultado não é saldo bancário, não inclui compras de cartão nem previsões, e pode estar incompleto.",
    ].join("\n"),
  );
}

async function leftoverAnswer(
  ownerId: string,
  view: PortfolioChatLeftoverView,
  month?: string,
  accountScope?: string,
) {
  const current = currentMonth();
  const selected = month ?? current;
  const period = formatMonth(selected);
  const leftoverContext = { month: selected, accountScope, view };
  const answer = (message: string) => ({ message, leftoverContext });
  if (view === "bank-balance") {
    return answer(
      `Não consigo confirmar o saldo bancário${accountScope ? " da conta indicada" : ""} em ${period}. As entradas e saídas registradas no InvestLab não mostram quanto você tem disponível no banco. Confira o saldo no app da instituição.`,
    );
  }

  if (accountScope) {
    return answer(
      `Não consigo separar ${view === "recorded" ? "o resultado registrado" : "a sobra projetada"} por conta em ${period}. Posso consultar o resultado geral de Finanças se você disser “no geral”.`,
    );
  }

  if (view === "recorded") {
    const result = await mcpPortfolioToolsService.getMyFinancialSummary(
      ownerId,
      selected,
    );
    const total = result.summary.periodResult;
    return answer(
      total === null
        ? `Não há dados suficientes para calcular o resultado registrado em ${period}. Isso não equivale a zero.`
        : `O resultado registrado em ${period} foi ${money(total)} (entradas realizadas menos saídas realizadas). Considera apenas os registros de Finanças, sem compras de cartão. Não é saldo bancário nem dinheiro disponível para investir.`,
    );
  }

  if (selected < current) {
    return answer(
      `A projeção para planejar só está disponível a partir do mês atual. Para ${period}, posso consultar o resultado registrado.`,
    );
  }
  const projection = await financialService.simulateMonthlyCapacity({
    month: selected,
  });
  const total = projection.baseBalanceCents;
  return answer(
    total === null
      ? `Ainda não há renda e despesas suficientes cadastradas para projetar a sobra de ${period}. Isso não equivale a zero.`
      : `A sobra projetada de ${period} é ${formatCurrencyCents(BigInt(total))}, com base no planejamento registrado em Finanças. É uma estimativa, não saldo bancário nem valor garantido para investir.`,
  );
}

async function objectiveAnswer(
  ownerId: string,
  review: "missing" | "oldest" | "progress",
  requestId: string,
) {
  const { objectives } = await mcpPortfolioToolsService.getMyObjectives(
    ownerId,
    requestId,
    review === "missing"
      ? { tracking: "missing" }
      : review === "oldest"
        ? { tracking: "observed", sortBy: "oldest_observation" }
        : { sortBy: "progress_desc" },
  );
  const filtered =
    review === "progress"
      ? objectives.filter((objective) => objective.progressPercent != null)
      : objectives;
  if (filtered.length === 0) {
    return review === "missing"
      ? "Não encontrei objetivos sem saldo observado."
      : review === "oldest"
        ? "Ainda não encontrei datas de saldo observado para comparar seus objetivos."
        : "Ainda não tenho metas e saldos suficientes para comparar o progresso dos seus objetivos.";
  }
  const limit = 8;
  const heading =
    review === "missing"
      ? "Objetivos sem saldo observado:"
      : review === "oldest"
        ? "Objetivos com os saldos observados mais antigos:"
        : "Objetivos com maior progresso registrado:";
  const lines = filtered.slice(0, limit).map((objective) => {
    if (review === "missing") return `• ${objective.name}`;
    if (review === "oldest" && objective.balanceTracking?.observedOn) {
      return `• ${objective.name}: saldo observado em ${displayDate(objective.balanceTracking.observedOn)}`;
    }
    return `• ${objective.name}: ${numberFormat.format(objective.progressPercent!)}% da meta`;
  });
  if (filtered.length > limit) {
    lines.push(`E mais ${filtered.length - limit} objetivo(s).`);
  }
  return [heading, ...lines].join("\n");
}

export class PortfolioChatQueryController {
  async post(request: Request, requestId: string) {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new ApplicationError("Revise a pergunta enviada.", 400);
    }
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success)
      throw new ApplicationError("Revise a pergunta enviada.", 400);

    const input = parsed.data;
    if (
      input.intent === "reserve-status" ||
      input.intent === "finance-summary"
    ) {
      const ownerId = authenticatedOwner();
      const message =
        input.intent === "reserve-status"
          ? await reserveStatusAnswer(requestId)
          : await monthlyFinanceSummaryAnswer(ownerId, input.month);
      return Response.json({ message });
    }

    if (
      input.intent === "portfolio-concentration" ||
      input.intent === "reconciliation-status"
    ) {
      authenticatedOwner();
      const result =
        input.intent === "portfolio-concentration"
          ? await portfolioChatConcentrationService.answer(
              { dimension: input.dimension, limit: input.limit },
              requestId,
            )
          : await portfolioChatReconciliationService.answer(
              { mode: input.mode, assetQuery: input.query, side: input.side },
              requestId,
            );
      logger.info("portfolio_chat_query_completed", {
        requestId,
        intent: input.intent,
        resultCount: 0,
      });
      return Response.json(result);
    }
    if (input.intent === "finance-leftover") {
      const result = await leftoverAnswer(
        authenticatedOwner(),
        input.leftoverView,
        input.month,
        input.accountScope,
      );
      logger.info("portfolio_chat_query_completed", {
        requestId,
        intent: input.intent,
        resultCount: 0,
      });
      return Response.json(result);
    }
    if (
      input.intent === "reserve-yield" ||
      input.intent === "finance-compare" ||
      input.intent === "objective-review"
    ) {
      const ownerId = authenticatedOwner();
      let message: string;
      let clarification: "cdi_percentage" | undefined;
      let reserveYield: ReserveYieldDisplay | undefined;
      let financeContext: { month: string; compareMonth?: string } | undefined;
      if (input.intent === "reserve-yield") {
        const defaulted = input.cdiPercentage === undefined;
        const reserve = await emergencyReserveYieldService.getYield(
          {
            cdiPercentage: input.cdiPercentage ?? defaultReserveCdiPercentage,
            month: input.month,
          },
          requestId,
        );
        message = reserveAnswer(reserve, defaulted);
        if (reserve.status === "available" || reserve.status === "partial") {
          reserveYield = {
            month: reserve.month,
            dailyGrossCents: reserve.dailyGrossCents,
            monthProjectionGrossCents: reserve.monthProjectionGrossCents,
            monthObservedRateScenarioGrossCents:
              reserve.monthObservedRateScenarioGrossCents,
            projectionUsesOnlyLatestRate: reserve.projectionUsesOnlyLatestRate,
            projectedMonthCount: reserve.projectedMonthCount,
            balanceCents: reserve.balanceCents,
            balanceDate: reserve.balanceDate,
            cdiPercentage: reserve.cdiPercentage,
            cdiPercentageDefaulted: defaulted,
            latestCdiDate: reserve.cdiSource.latestDate,
            latestDailyRatePercent: reserve.cdiSource.latestDailyRatePercent,
          };
        }
        if (reserve.status === "missing_cdi_percentage") {
          clarification = "cdi_percentage";
        }
      } else if (input.intent === "finance-compare") {
        ({ message, financeContext } = await financeAnswer(
          ownerId,
          input.month,
          input.compareMonth,
          input.financeView,
        ));
      } else {
        message = await objectiveAnswer(ownerId, input.review, requestId);
      }
      logger.info("portfolio_chat_query_completed", {
        requestId,
        intent: input.intent,
        resultCount: 0,
      });
      return Response.json({
        message,
        clarification,
        financeContext,
        reserveYield,
      });
    }

    const result = await portfolioChatQueryService.query(
      input as PortfolioChatQuery,
      requestId,
    );
    logger.info("portfolio_chat_query_completed", {
      requestId,
      intent: input.intent,
      resultCount: "items" in result ? (result.items?.length ?? 0) : 0,
    });
    return Response.json(result);
  }
}

export const portfolioChatQueryController = new PortfolioChatQueryController();

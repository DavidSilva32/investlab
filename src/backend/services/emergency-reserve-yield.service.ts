import Decimal from "decimal.js";
import { ApplicationError } from "@/backend/errors/application-error";
import { bcbReferenceRatesService } from "@/backend/services/bcb-reference-rates.service";
import { emergencyReserveService } from "@/backend/services/emergency-reserve.service";
import { requireDataOwnerId } from "@/infrastructure/auth/data-owner-context";

const PreciseDecimal = Decimal.clone({ precision: 50 });
const zone = "America/Sao_Paulo";
const dateInSaoPaulo = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(new Date());

function addDays(date: string, days: number) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

function lastDateOfMonth(month: string) {
  const year = Number(month.slice(0, 4));
  const nextMonth = Number(month.slice(5, 7));
  return new Date(Date.UTC(year, nextMonth, 0)).toISOString().slice(0, 10);
}

function easterSunday(year: number) {
  const a = year % 19;
  const century = Math.floor(year / 100);
  const remainder = year % 100;
  const h =
    (19 * a +
      century -
      Math.floor(century / 4) -
      Math.floor((century - Math.floor((century + 8) / 25) + 1) / 3) +
      15) %
    30;
  const l =
    (32 +
      2 * (century % 4) +
      2 * Math.floor(remainder / 4) -
      h -
      (remainder % 4)) %
    7;
  const numerator = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  const month = Math.floor(numerator / 31);
  const day = (numerator % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
}

function isWeekday(date: string) {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day !== 0 && day !== 6;
}

/**
 * Projection calendar, not an assertion about official dates. Actual rate
 * observations take precedence over calendar assumptions. Reduced OTC hours
 * on 24 or 31 December do not by themselves prevent publication of CDI.
 */
export function isProjectedCdiBusinessDay(date: string) {
  if (!isWeekday(date)) return false;
  const year = Number(date.slice(0, 4));
  const easter = easterSunday(year);
  const holidays = [
    "01-01",
    "04-21",
    "05-01",
    "09-07",
    "10-12",
    "11-02",
    "11-15",
    ...(year >= 2024 ? ["11-20"] : []),
    "12-25",
  ];
  return (
    !holidays.includes(date.slice(5)) &&
    ![-48, -47, -2, 60].some((offset) => addDays(easter, offset) === date)
  );
}

const assumptions = [
  "O saldo informado não vincula aplicações ou movimentações. A taxa informada é aplicada uniformemente ao saldo observado, sem aportes ou resgates.",
  "Os valores são cenários brutos, sem IR, IOF ou taxas; não representam o rendimento efetivamente realizado.",
  "A projeção mantém o último CDI publicado e usa um calendário estimado de dias úteis, sujeito a alterações no mercado.",
];

export type EmergencyReserveYieldInput = {
  month?: string;
  cdiPercentage?: number;
};

type EmergencyReserveYieldStatus =
  | "available"
  | "partial"
  | "missing_balance"
  | "missing_cdi_percentage"
  | "missing_cdi_rates";

type ReserveBalance = {
  hasObservedBalance: boolean;
  balanceCents: string | null;
  balanceDate: string | null;
};

const dependencies = {
  getSummary: (requestId?: string): Promise<ReserveBalance> =>
    emergencyReserveService.getSummary(requestId),
  getDailyRates: (from: string, through: string) =>
    bcbReferenceRatesService.getDailyCdiRates(from, through),
  today: dateInSaoPaulo,
};

export class EmergencyReserveYieldService {
  constructor(private readonly sources: typeof dependencies = dependencies) {}

  async getYield(
    { month, cdiPercentage }: EmergencyReserveYieldInput = {},
    requestId?: string,
  ) {
    requireDataOwnerId();
    const asOf = this.sources.today();
    const currentMonth = asOf.slice(0, 7);
    if (month !== undefined && !/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) {
      throw new ApplicationError(
        "Informe um mês válido no formato AAAA-MM.",
        400,
      );
    }
    const selectedMonth = month ?? currentMonth;
    const monthStart = `${selectedMonth}-01`;
    const monthEnd = lastDateOfMonth(selectedMonth);
    const percentage =
      typeof cdiPercentage === "number" &&
      Number.isFinite(cdiPercentage) &&
      cdiPercentage > 0 &&
      cdiPercentage <= 1_000
        ? cdiPercentage
        : null;
    const summary = await this.sources.getSummary(requestId);
    const balanceCents =
      summary.hasObservedBalance &&
      summary.balanceCents &&
      /^\d+$/.test(summary.balanceCents)
        ? summary.balanceCents
        : null;
    const empty = {
      status: "missing_balance" as EmergencyReserveYieldStatus,
      month: selectedMonth,
      asOf,
      balanceCents,
      balanceDate: summary.balanceDate,
      cdiPercentage: percentage,
      cdiSource: {
        name: "Banco Central do Brasil, SGS 12",
        url: "https://www3.bcb.gov.br/sgspub/consultarvalores/consultarValoresSeries.do?hdOidSeriesSelecionadas=12&method=consultarGraficoPorId",
        latestDate: null as string | null,
        latestDailyRatePercent: null as string | null,
      },
      dailyGrossCents: null as string | null,
      todayGrossCents: null as string | null,
      todayRateStatus: "unavailable" as
        | "published"
        | "unpublished"
        | "weekend"
        | "estimated_market_holiday"
        | "unavailable",
      monthObservedRateScenarioGrossCents: null as string | null,
      monthProjectionGrossCents: null as string | null,
      projectionUsesOnlyLatestRate: false,
      monthRealizedGrossCents: null,
      officialMonthCount: 0,
      officialMonthThrough: null as string | null,
      projectedMonthCount: 0,
      missingOfficialDates: [] as string[],
      limitations: [...assumptions],
    };
    if (balanceCents === null) {
      empty.limitations.unshift("Nenhum saldo da reserva foi informado.");
      return empty;
    }
    if (percentage === null) {
      empty.status = "missing_cdi_percentage";
      empty.limitations.unshift(
        "A reserva não tem percentual do CDI confirmado. Informe o percentual para simular.",
      );
      return empty;
    }
    const recentFrom = addDays(asOf, -14);
    const scanFrom =
      selectedMonth === currentMonth && monthStart < recentFrom
        ? monthStart
        : recentFrom;
    const [recent, earlierMonth] = await Promise.all([
      this.sources.getDailyRates(scanFrom, asOf),
      selectedMonth < currentMonth
        ? this.sources.getDailyRates(monthStart, monthEnd)
        : Promise.resolve(null),
    ]);
    const latest = recent?.filter((row) => isWeekday(row.date)).at(-1);
    if (!latest && !earlierMonth?.length) {
      empty.status = "missing_cdi_rates";
      empty.limitations.unshift("Não há observação recente do CDI disponível.");
      return empty;
    }

    const requestedRows =
      selectedMonth === currentMonth ? recent : earlierMonth;
    const official = new Map(
      requestedRows
        ?.filter(
          (row) =>
            row.date >= monthStart &&
            row.date <= monthEnd &&
            row.date <= asOf &&
            isWeekday(row.date),
        )
        .map((row) => [row.date, row.dailyRatePercent]),
    );
    const latestOfficialMonth = [...official.keys()].sort().at(-1) ?? null;
    const officialRates: string[] = [];
    const combinedRates: string[] = [];
    const missingOfficialDates: string[] = [];
    let projectedMonthCount = 0;
    let businessDayCount = 0;
    for (let date = monthStart; date <= monthEnd; date = addDays(date, 1)) {
      const isBusinessDay = isProjectedCdiBusinessDay(date);
      if (isBusinessDay) businessDayCount += 1;
      const officialRate = official.get(date);
      if (officialRate !== undefined) {
        officialRates.push(officialRate);
        combinedRates.push(officialRate);
      } else if (isBusinessDay) {
        const shouldBePublished = date < asOf;
        if (shouldBePublished) {
          missingOfficialDates.push(date);
        } else if (selectedMonth === currentMonth && latest) {
          combinedRates.push(latest.dailyRatePercent);
          projectedMonthCount += 1;
        }
      }
    }
    const apply = (dailyRates: string[]) => {
      const balance = new PreciseDecimal(balanceCents);
      const gain = dailyRates
        .reduce(
          (value, rate) =>
            value.mul(
              new PreciseDecimal(rate).mul(percentage).div(10_000).plus(1),
            ),
          balance,
        )
        .minus(balance);
      return gain.toDecimalPlaces(0, PreciseDecimal.ROUND_HALF_UP).toFixed(0);
    };
    const todayOfficial = recent?.find((row) => row.date === asOf);
    const contiguous =
      missingOfficialDates.length === 0 && requestedRows !== null;
    const projectionRate =
      selectedMonth === currentMonth &&
      latest &&
      latest.date >= addDays(asOf, -7)
        ? latest.dailyRatePercent
        : null;
    const canProject = projectionRate !== null;
    const projectionUsesOnlyLatestRate = canProject && !contiguous;
    const limitations = [...assumptions];
    if (selectedMonth > currentMonth) {
      limitations.unshift(
        "A projeção está disponível apenas para o mês atual.",
      );
    }
    if (missingOfficialDates.length > 0) {
      limitations.unshift(
        "Há dias úteis esperados sem CDI publicado na janela; não foram preenchidos como rendimento observado.",
      );
    }
    if (projectionUsesOnlyLatestRate) {
      limitations.unshift(
        "A projeção simula todos os dias úteis com a última taxa publicada. As lacunas não viram taxas observadas.",
      );
    }
    if (requestedRows === null && selectedMonth <= currentMonth) {
      limitations.unshift(
        "Não foi possível consultar a série oficial do mês solicitado.",
      );
    }
    return {
      ...empty,
      status:
        (canProject && contiguous) ||
        (selectedMonth < currentMonth && contiguous && officialRates.length > 0)
          ? ("available" as const)
          : ("partial" as const),
      cdiSource: {
        ...empty.cdiSource,
        latestDate: latest?.date ?? null,
        latestDailyRatePercent: latest?.dailyRatePercent ?? null,
      },
      dailyGrossCents: latest ? apply([latest.dailyRatePercent]) : null,
      todayGrossCents: !isWeekday(asOf)
        ? "0"
        : todayOfficial
          ? apply([todayOfficial.dailyRatePercent])
          : !isProjectedCdiBusinessDay(asOf)
            ? "0"
            : null,
      todayRateStatus: !isWeekday(asOf)
        ? "weekend"
        : todayOfficial
          ? "published"
          : !isProjectedCdiBusinessDay(asOf)
            ? "estimated_market_holiday"
            : "unpublished",
      monthObservedRateScenarioGrossCents:
        contiguous && officialRates.length > 0 ? apply(officialRates) : null,
      monthProjectionGrossCents:
        projectionRate === null
          ? null
          : projectionUsesOnlyLatestRate
            ? apply(Array<string>(businessDayCount).fill(projectionRate))
            : apply(combinedRates),
      projectionUsesOnlyLatestRate,
      officialMonthCount: officialRates.length,
      officialMonthThrough: latestOfficialMonth,
      projectedMonthCount: projectionUsesOnlyLatestRate
        ? businessDayCount
        : canProject
          ? projectedMonthCount
          : 0,
      missingOfficialDates,
      limitations,
    };
  }
}

export const emergencyReserveYieldService = new EmergencyReserveYieldService();

import { describe, expect, it, vi } from "vitest";
import {
  bcbReferenceRatesService,
  type BcbDailyCdiRate,
} from "@/backend/services/bcb-reference-rates.service";
import { emergencyReserveService } from "@/backend/services/emergency-reserve.service";
import {
  EmergencyReserveYieldService,
  isProjectedCdiBusinessDay,
} from "@/backend/services/emergency-reserve-yield.service";
import { runWithDataOwner } from "@/infrastructure/auth/data-owner-context";

function build(today: string, observations: BcbDailyCdiRate[] | null) {
  const getSummary = vi.fn(
    async (): Promise<{
      hasObservedBalance: boolean;
      balanceCents: string | null;
      balanceDate: string | null;
    }> => ({
      hasObservedBalance: true,
      balanceCents: "1000000",
      balanceDate: "2026-12-02",
    }),
  );
  const getDailyRates = vi.fn(
    async (from: string, through: string) =>
      observations?.filter((row) => row.date >= from && row.date <= through) ??
      null,
  );
  const service = new EmergencyReserveYieldService({
    today: () => today,
    getSummary,
    getDailyRates,
  });
  return { service, getSummary, getDailyRates };
}

const official = (date: string, dailyRatePercent = "0.050000") => ({
  date,
  dailyRatePercent,
});

const forOwner = <T>(read: () => T) => runWithDataOwner("test-owner", read);

describe("EmergencyReserveYieldService", () => {
  it("requires the owner context before reading private reserve data", async () => {
    const { service, getSummary } = build("2026-12-03", []);
    await expect(service.getYield()).rejects.toThrow("data owner");
    expect(getSummary).not.toHaveBeenCalled();
  });

  it("never assumes a contracted percentage or calls the rates source without one", async () => {
    const { service, getDailyRates } = build("2026-12-03", []);
    await expect(forOwner(() => service.getYield())).resolves.toMatchObject({
      balanceCents: "1000000",
      status: "missing_cdi_percentage",
      cdiPercentage: null,
      dailyGrossCents: null,
      monthProjectionGrossCents: null,
      monthRealizedGrossCents: null,
    });
    expect(getDailyRates).not.toHaveBeenCalled();
  });

  it("compounds daily percentages and separately labels history and projection", async () => {
    const { service } = build("2026-12-03", [
      official("2026-12-01", "0.045"),
      official("2026-12-02"),
    ]);
    const result = await forOwner(() =>
      service.getYield({ cdiPercentage: 110 }),
    );
    expect(result).toMatchObject({
      status: "available",
      dailyGrossCents: "550",
      todayGrossCents: null,
      monthObservedRateScenarioGrossCents: "1045",
      monthRealizedGrossCents: null,
      officialMonthCount: 2,
      officialMonthThrough: "2026-12-02",
      cdiSource: { latestDate: "2026-12-02" },
    });
    expect(result.projectedMonthCount).toBe(20);
    expect(result.monthProjectionGrossCents).toBe("12114");
  });

  it("reports zero on a weekend and does not treat it as a missing rate", async () => {
    const { service } = build("2026-02-01", [official("2026-01-30")]);
    await expect(
      forOwner(() => service.getYield({ cdiPercentage: 100 })),
    ).resolves.toMatchObject({
      todayGrossCents: "0",
      dailyGrossCents: "500",
      missingOfficialDates: [],
      officialMonthCount: 0,
      projectedMonthCount: 18,
    });
  });

  it("keeps an explicitly published weekday result separate from forecast", async () => {
    const { service } = build("2026-12-02", [
      official("2026-12-01"),
      official("2026-12-02", "0.04"),
    ]);
    await expect(
      forOwner(() => service.getYield({ cdiPercentage: 100 })),
    ).resolves.toMatchObject({
      todayGrossCents: "400",
      dailyGrossCents: "400",
      monthObservedRateScenarioGrossCents: "900",
    });
  });

  it("projects a hypothetical full month without treating gaps as observed", async () => {
    const { service } = build("2026-12-03", [official("2026-12-01")]);
    await expect(
      forOwner(() => service.getYield({ cdiPercentage: 100 })),
    ).resolves.toMatchObject({
      status: "partial",
      dailyGrossCents: "500",
      missingOfficialDates: ["2026-12-02"],
      monthObservedRateScenarioGrossCents: null,
      monthProjectionGrossCents: "11058",
      projectionUsesOnlyLatestRate: true,
      projectedMonthCount: 22,
    });
  });

  it("does not forecast with a stale official observation", async () => {
    const { service } = build("2026-12-12", [official("2026-12-02")]);
    await expect(
      forOwner(() => service.getYield({ cdiPercentage: 100 })),
    ).resolves.toMatchObject({
      dailyGrossCents: "500",
      monthProjectionGrossCents: null,
      projectionUsesOnlyLatestRate: false,
      projectedMonthCount: 0,
    });
  });

  it("reports unavailable official rates rather than zero return", async () => {
    const { service } = build("2026-12-03", null);
    await expect(
      forOwner(() => service.getYield({ cdiPercentage: 100 })),
    ).resolves.toMatchObject({
      status: "missing_cdi_rates",
      dailyGrossCents: null,
      monthProjectionGrossCents: null,
    });
  });

  it("excludes weekdays on fixed and movable banking holidays in projections", () => {
    expect(isProjectedCdiBusinessDay("2026-02-16")).toBe(false);
    expect(isProjectedCdiBusinessDay("2026-02-17")).toBe(false);
    expect(isProjectedCdiBusinessDay("2026-04-03")).toBe(false);
    expect(isProjectedCdiBusinessDay("2026-06-04")).toBe(false);
    expect(isProjectedCdiBusinessDay("2026-07-09")).toBe(true);
    expect(isProjectedCdiBusinessDay("2026-11-20")).toBe(false);
    expect(isProjectedCdiBusinessDay("2026-12-24")).toBe(true);
    expect(isProjectedCdiBusinessDay("2026-12-25")).toBe(false);
    expect(isProjectedCdiBusinessDay("2026-12-26")).toBe(false);
    expect(isProjectedCdiBusinessDay("2026-12-31")).toBe(true);
  });
});

describe("historical reserve yield scenarios", () => {
  it("uses the selected month's historical rates without pretending today's balance was available then", async () => {
    const officialDates = [
      2, 5, 6, 7, 8, 9, 12, 13, 14, 15, 16, 19, 20, 21, 22, 23, 26, 27, 28, 29,
      30,
    ].map((day) => official(`2026-01-${String(day).padStart(2, "0")}`));
    const { service, getDailyRates } = build("2026-12-03", officialDates);
    await expect(
      forOwner(() =>
        service.getYield({ month: "2026-01", cdiPercentage: 100 }),
      ),
    ).resolves.toMatchObject({
      status: "available",
      balanceDate: "2026-12-02",
      cdiSource: { latestDate: null },
      dailyGrossCents: null,
      month: "2026-01",
      officialMonthCount: 21,
      officialMonthThrough: "2026-01-30",
      monthObservedRateScenarioGrossCents: "10553",
      monthRealizedGrossCents: null,
      monthProjectionGrossCents: null,
    });
    expect(getDailyRates).toHaveBeenCalledWith("2026-01-01", "2026-01-31");
  });

  it("rejects malformed months instead of falling back to the current month", async () => {
    const { service, getSummary } = build("2026-12-03", []);
    await expect(
      forOwner(() =>
        service.getYield({ month: "2026-13", cdiPercentage: 100 }),
      ),
    ).rejects.toThrow("mês válido");
    expect(getSummary).not.toHaveBeenCalled();
  });
});

describe("reserve yield data availability and market dates", () => {
  it("returns no figures and avoids BCB when there is no recorded reserve balance", async () => {
    const { service, getSummary, getDailyRates } = build("2026-12-03", []);
    getSummary.mockResolvedValueOnce({
      hasObservedBalance: false,
      balanceCents: null,
      balanceDate: null,
    });
    const result = await forOwner(() =>
      service.getYield({ cdiPercentage: 100 }),
    );
    expect(result).toMatchObject({
      status: "missing_balance",
      balanceCents: null,
      monthProjectionGrossCents: null,
    });
    expect(result.limitations).toContain(
      "Nenhum saldo da reserva foi informado.",
    );
    expect(getDailyRates).not.toHaveBeenCalled();
  });

  it("checks the full current month even late in the month and labels a holiday as estimated", async () => {
    const { service, getDailyRates } = build("2026-12-25", [
      official("2026-12-24"),
    ]);
    const result = await forOwner(() =>
      service.getYield({ cdiPercentage: 100 }),
    );
    expect(getDailyRates).toHaveBeenCalledWith("2026-12-01", "2026-12-25");
    expect(result).toMatchObject({
      todayGrossCents: "0",
      todayRateStatus: "estimated_market_holiday",
      monthProjectionGrossCents: "11058",
      projectionUsesOnlyLatestRate: true,
    });
    expect(isProjectedCdiBusinessDay("2023-11-20")).toBe(true);
  });

  it("does not present a forecast for a requested future month", async () => {
    const { service } = build("2026-12-03", [official("2026-12-02")]);
    const result = await forOwner(() =>
      service.getYield({ month: "2027-01", cdiPercentage: 100 }),
    );
    expect(result).toMatchObject({
      status: "partial",
      month: "2027-01",
      monthProjectionGrossCents: null,
    });
    expect(result.limitations).toContain(
      "A projeção está disponível apenas para o mês atual.",
    );
  });

  it("reports an unavailable historical feed separately from today's recent rate", async () => {
    const { service, getDailyRates } = build("2026-12-03", [
      official("2026-12-02"),
    ]);
    getDailyRates
      .mockResolvedValueOnce([official("2026-12-02")])
      .mockResolvedValueOnce(null);
    const result = await forOwner(() =>
      service.getYield({ month: "2026-11", cdiPercentage: 100 }),
    );
    expect(result).toMatchObject({
      status: "partial",
      dailyGrossCents: "500",
      monthObservedRateScenarioGrossCents: null,
    });
    expect(result.limitations).toContain(
      "Não foi possível consultar a série oficial do mês solicitado.",
    );
  });

  it("uses production dependencies and respects the São Paulo date boundary", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-03T01:00:00Z"));
    const summarySpy = vi
      .spyOn(emergencyReserveService, "getSummary")
      .mockResolvedValue({
        hasObservedBalance: true,
        balanceCents: "1000000",
        balanceDate: "2026-12-01",
      } as Awaited<ReturnType<typeof emergencyReserveService.getSummary>>);
    const seriesSpy = vi
      .spyOn(bcbReferenceRatesService, "getDailyCdiRates")
      .mockResolvedValue([official("2026-12-01"), official("2026-12-02")]);
    try {
      await expect(
        forOwner(() =>
          new EmergencyReserveYieldService().getYield(
            { cdiPercentage: 100 },
            "request-sao-paulo",
          ),
        ),
      ).resolves.toMatchObject({
        asOf: "2026-12-02",
        todayRateStatus: "published",
      });
      expect(summarySpy).toHaveBeenCalledWith("request-sao-paulo");
      expect(seriesSpy).toHaveBeenCalledWith("2026-11-18", "2026-12-02");
    } finally {
      vi.useRealTimers();
      summarySpy.mockRestore();
      seriesSpy.mockRestore();
    }
  });
});

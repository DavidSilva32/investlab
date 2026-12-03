export const defaultReserveCdiPercentage = 100;

export type ReserveYieldDisplay = {
  month: string;
  dailyGrossCents: string | null;
  monthProjectionGrossCents: string | null;
  monthObservedRateScenarioGrossCents: string | null;
  projectionUsesOnlyLatestRate: boolean;
  projectedMonthCount: number;
  balanceCents: string | null;
  balanceDate: string | null;
  cdiPercentage: number | null;
  cdiPercentageDefaulted?: boolean;
  latestCdiDate: string | null;
  latestDailyRatePercent: string | null;
};

export type ReserveYieldResponse = {
  message: string;
  reserveYield?: ReserveYieldDisplay;
};

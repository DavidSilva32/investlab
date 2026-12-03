// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { ReserveYieldResult } from "@/components/reserve-yield-result";
import type { ReserveYieldDisplay } from "@/lib/reserve-yield-display";

const projection: ReserveYieldDisplay = {
  month: "2026-12",
  dailyGrossCents: "500",
  monthProjectionGrossCents: "11058",
  monthObservedRateScenarioGrossCents: null,
  projectionUsesOnlyLatestRate: true,
  projectedMonthCount: 22,
  balanceCents: "1000000",
  balanceDate: "2026-11-25",
  cdiPercentage: 100,
  cdiPercentageDefaulted: true,
  latestCdiDate: "2026-12-01",
  latestDailyRatePercent: "0.050000",
};

afterEach(cleanup);

it("puts both gross amounts first and keeps details collapsed", () => {
  render(<ReserveYieldResult result={projection} />);
  expect(screen.getByText("Por dia útil")).toBeTruthy();
  expect(screen.getByText(/5,00/)).toBeTruthy();
  expect(screen.getByText("Projeção do mês")).toBeTruthy();
  expect(screen.getByText(/110,58/)).toBeTruthy();
  expect(screen.getByText(/100% do CDI \(padrão\)/)).toBeTruthy();
  expect(screen.getByText(/último CDI nos dias úteis/)).toBeTruthy();
  const details = screen.getByText("Como foi calculado").closest("details");
  expect(details?.open).toBe(false);
  expect(details?.textContent).toContain("22 dias úteis");
  expect(details?.textContent).toContain("01/12/2026");
});

it("labels an observed-rate scenario and keeps unavailable amounts distinct from zero", () => {
  render(
    <ReserveYieldResult
      result={{
        ...projection,
        dailyGrossCents: null,
        monthProjectionGrossCents: null,
        monthObservedRateScenarioGrossCents: "0",
        balanceDate: null,
        cdiPercentage: null,
        latestCdiDate: null,
        latestDailyRatePercent: null,
        projectionUsesOnlyLatestRate: false,
      }}
    />,
  );
  expect(screen.getByText("Cenário do mês")).toBeTruthy();
  expect(screen.getByText("Indisponível")).toBeTruthy();
  expect(screen.getByText(/0,00/)).toBeTruthy();
  expect(screen.queryByText(/dias úteis projetados/)).toBeNull();
});

it("allows a known reference date even when the daily rate was not included", () => {
  render(
    <ReserveYieldResult
      result={{
        ...projection,
        latestDailyRatePercent: null,
        projectedMonthCount: 0,
        projectionUsesOnlyLatestRate: false,
      }}
    />,
  );
  expect(screen.getByText(/CDI do Banco Central em 01\/12\/2026/)).toBeTruthy();
  expect(screen.queryByText(/dias úteis projetados/)).toBeNull();
});

// @vitest-environment jsdom
import { cleanup } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import {
  DashboardNextAction,
  getDashboardNextActions,
} from "@/app/(private)/_components/dashboard-next-action";
import type { EmergencyReserveCalculation } from "@/lib/emergency-reserve";

const configuredReserve: EmergencyReserveCalculation = {
  monthlyExpenses: 1000,
  targetMonths: 3,
  balance: 3000,
  referenceDate: "2026-09-01",
  targetValue: 3000,
  coveredMonths: 3,
  difference: 0,
  progressPercentage: 100,
  status: "on_target",
};

describe("DashboardNextAction", () => {
  afterEach(cleanup);

  it("offers position review when values are missing", () => {
    expect(getDashboardNextActions({ missingValueCount: 1 })[0]?.href).toBe(
      "/carteira?view=positions",
    );
  });

  it("offers reserve setup when monthly expenses are not configured", () => {
    expect(
      getDashboardNextActions({
        missingValueCount: 0,
        reserve: { ...configuredReserve, monthlyExpenses: null },
      })[0]?.href,
    ).toBe(
      "/carteira?panel=objectives&objective=reserve&screen=reserve-settings",
    );
  });

  it("offers reserve setup when settings are marked unconfigured", () => {
    expect(
      getDashboardNextActions({
        missingValueCount: 0,
        reserve: {
          ...configuredReserve,
          status: "not_configured",
        },
      })[0]?.kind,
    ).toBe("reserve-setup");
  });

  it("offers reserve review only for a known below-target difference", () => {
    expect(
      getDashboardNextActions({
        missingValueCount: 0,
        reserve: {
          ...configuredReserve,
          status: "below_target",
          difference: null,
        },
      }),
    ).toEqual([]);

    expect(
      getDashboardNextActions({
        missingValueCount: 0,
        reserve: {
          ...configuredReserve,
          status: "below_target",
          difference: 100,
        },
      })[0]?.href,
    ).toBe("/carteira?panel=objectives&objective=reserve");
  });

  it("shows the three financial priorities without guessing missing inputs", () => {
    const actions = getDashboardNextActions({
      missingValueCount: 1,
      financeCompleteness: "no_data",
      reserve: {
        ...configuredReserve,
        status: "below_target",
        difference: 100,
      },
    });

    expect(actions.map(({ kind }) => kind)).toEqual([
      "record-month",
      "missing-values",
      "reserve-below-target",
    ]);
    expect(
      renderToStaticMarkup(<DashboardNextAction actions={actions} />),
    ).toContain('href="/financas?novo=lancamento"');
    expect(actions[0]?.label).toBe("Registrar lançamento");
  });

  it("has no redundant action when the portfolio and reserve are complete", () => {
    const action = getDashboardNextActions({
      missingValueCount: 0,
      reserve: configuredReserve,
    });
    expect(action).toEqual([]);
    expect(renderToStaticMarkup(<DashboardNextAction actions={action} />)).toBe(
      "",
    );
  });
});

import { describe, expect, it } from "vitest";
import {
  comparePlannerReview,
  plannerCurrency,
  plannerFollowUp,
  plannerMeetingSummary,
} from "@/lib/planner-summary";

const previous = {
  referenceDate: "2026-10-31",
  savedAt: "2026-11-01T12:00:00Z",
  knownValueCents: "4200000",
  complete: true,
};
const current = {
  ...previous,
  referenceDate: "2026-11-30",
  knownValueCents: "4455000",
};

describe("planner aggregations", () => {
  it("compares sourced, complete observations and keeps measured zero", () => {
    expect(comparePlannerReview(current, previous)).toBe("255000");
    expect(comparePlannerReview(previous, previous)).toBe("0");
    expect(plannerCurrency("0")).toBe("R$ 0,00");
    expect(plannerCurrency("-255000")).toBe("−R$ 2.550,00");
  });
  it("does not label missing or partial results as changes", () => {
    expect(comparePlannerReview(null, previous)).toBeNull();
    expect(comparePlannerReview(current, null)).toBeNull();
    expect(comparePlannerReview(previous, current)).toBeNull();
    expect(
      comparePlannerReview({ ...current, complete: false }, previous),
    ).toBeNull();
    expect(
      comparePlannerReview({ ...current, knownValueCents: "bad" }, previous),
    ).toBeNull();
    expect(
      comparePlannerReview(current, { ...previous, knownValueCents: "bad" }),
    ).toBeNull();
    expect(
      comparePlannerReview(current, { ...previous, knownValueCents: null }),
    ).toBeNull();
  });
  it("includes dated sources without mistaking balance change for contributions", () => {
    const draft = plannerMeetingSummary({
      name: "Marina Fictícia",
      current,
      previous,
      sources: [{ source: "Extrato fictício", referenceDate: "2026-11-28" }],
      goals: [{ name: "Reserva" }],
    });
    expect(draft).toContain(
      "Posição em 30/11/2026 | Base da última revisão: 31/10/2026",
    );
    expect(draft).toContain("Extrato fictício (28/11/2026)");
    expect(draft).toContain("Metas cadastradas: Reserva.");
    expect(draft).toContain("Pontos de conversa:");
    expect(draft).toContain("Não separa aportes de rendimento");
    const empty = plannerMeetingSummary({
      name: "Marina Fictícia",
      current: null,
      previous: null,
      sources: [],
      goals: [],
    });
    expect(empty).toContain("Não há posição disponível");
    expect(empty).not.toContain("R$ 0");
    const partial = plannerMeetingSummary({
      name: "Marina Fictícia",
      current: { ...current, complete: false, knownValueCents: null },
      previous,
      sources: [],
      goals: [],
    });
    expect(partial).toContain("Saldo parcial: Indisponível");
    const first = plannerMeetingSummary({
      name: "Marina Fictícia",
      current,
      previous: null,
      sources: [],
      goals: [],
    });
    expect(first).toContain("Posição em 30/11/2026");
    expect(first).not.toContain("Base da última revisão");
    expect(first).toContain("Não há base comparável");
  });
  it("distinguishes overdue data and upcoming meetings from unknowns", () => {
    const today = "2026-12-10";
    expect(
      plannerFollowUp({
        today,
        meetingDate: "2026-12-17",
        referenceDate: "2026-10-25",
      }),
    ).toHaveLength(2);
    expect(
      plannerFollowUp({
        today,
        meetingDate: "2026-12-18",
        referenceDate: "2026-11-30",
      }),
    ).toEqual([]);
    expect(
      plannerFollowUp({
        today,
        meetingDate: "2026-12-09",
        referenceDate: null,
      }),
    ).toEqual([]);
    expect(
      plannerFollowUp({ today, meetingDate: null, referenceDate: null }),
    ).toEqual([]);
  });
});

import { comparePlannerGoalProgress } from "@/lib/planner-summary";

it("compares only separate dated observations of the same goal", () => {
  const current = {
    id: "goal",
    progressCents: "250000",
    observedOn: "2026-12-01",
  };
  const baseline = {
    id: "goal",
    progressCents: "200000",
    observedOn: "2026-11-01",
  };
  expect(comparePlannerGoalProgress(current, [baseline])).toBe("50000");
  expect(
    comparePlannerGoalProgress(current, [
      { ...baseline, progressCents: "250000" },
    ]),
  ).toBe("0");
  expect(
    comparePlannerGoalProgress({ ...current, progressCents: "0" }, [baseline]),
  ).toBe("-200000");
  expect(comparePlannerGoalProgress(current, undefined)).toBeNull();
  expect(
    comparePlannerGoalProgress(current, [{ ...baseline, id: "other" }]),
  ).toBeNull();
  expect(
    comparePlannerGoalProgress(current, [
      { ...baseline, observedOn: current.observedOn },
    ]),
  ).toBeNull();
  expect(
    comparePlannerGoalProgress(current, [{ ...baseline, progressCents: null }]),
  ).toBeNull();
  expect(
    comparePlannerGoalProgress({ ...current, progressCents: null }, [baseline]),
  ).toBeNull();
  expect(
    comparePlannerGoalProgress({ ...current, observedOn: null }, [baseline]),
  ).toBeNull();
});

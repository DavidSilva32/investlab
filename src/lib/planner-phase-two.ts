export const referenceStalenessDays = 35;

type Reference = { source: string; referenceDate: string };
type MonthlyAmount = { month: string; amountCents: string };
const millisPerDay = 86_400_000;
const saoPauloDay = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function calendarDay(day: string) {
  const timestamp = Date.parse(day + "T00:00:00.000Z");
  return Number.isFinite(timestamp) &&
    new Date(timestamp).toISOString().slice(0, 10) === day
    ? timestamp
    : null;
}

export function plannerReference(
  sources: readonly Reference[],
  now = new Date(),
) {
  const today = calendarDay(saoPauloDay.format(now))!;
  let newest: Reference | null = null;
  let newestDay = -Infinity;

  for (const source of sources) {
    const day = calendarDay(source.referenceDate);
    if (day !== null && day <= today && day > newestDay) {
      newest = source;
      newestDay = day;
    }
  }
  if (!newest) return null;
  return {
    ...newest,
    stale: today - newestDay > referenceStalenessDays * millisPerDay,
  };
}

export function compareContributionTarget(
  month: string,
  target: MonthlyAmount | null,
  contribution: MonthlyAmount | null,
) {
  const targetCents = target?.month === month ? target.amountCents : null;
  const contributionCents =
    contribution?.month === month ? contribution.amountCents : null;
  return {
    month,
    targetCents,
    contributionCents,
    remainingCents:
      targetCents !== null && contributionCents !== null
        ? (BigInt(targetCents) - BigInt(contributionCents)).toString()
        : null,
  };
}

export const plannerActionRoles = ["planner", "client", "both"] as const;
export type PlannerActionRole = (typeof plannerActionRoles)[number];
export type PlannerActionItem = {
  text: string;
  dueDate: string | null;
  completed: boolean;
  responsible?: PlannerActionRole | null;
};
export type PlannerNextAction = PlannerActionItem & {
  additional?: PlannerActionItem[];
  revision?: string;
};
export type PlannerMeetingRecord = {
  id: string;
  savedAt: string;
  summary: string;
  nextAction: PlannerNextAction | null;
};

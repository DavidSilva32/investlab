type PlannerMeetingRow = {
  acceptedAt: string | null;
  meetingDate?: string | null;
};

const DAY_MS = 86_400_000;
const UPCOMING_DAYS = 7;

const plannerDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function calendarDay(date: string) {
  return Date.parse(date + "T00:00:00.000Z");
}

export function prioritizePlannerMeetings<Row extends PlannerMeetingRow>(
  rows: readonly Row[],
  now = new Date(),
) {
  const today = calendarDay(plannerDate.format(now));

  return rows
    .map((row) => {
      const date = row.acceptedAt ? row.meetingDate : null;
      if (!date) return { row, priority: null };
      const day = calendarDay(date);
      if (
        !Number.isFinite(day) ||
        new Date(day).toISOString().slice(0, 10) !== date
      )
        return { row, priority: null };
      const daysUntil = (day - today) / DAY_MS;
      const priority =
        daysUntil >= 0 && daysUntil <= UPCOMING_DAYS
          ? { date, daysUntil }
          : null;
      return { row, priority };
    })
    .sort(
      (a, b) =>
        (a.priority?.daysUntil ?? UPCOMING_DAYS + 1) -
        (b.priority?.daysUntil ?? UPCOMING_DAYS + 1),
    );
}

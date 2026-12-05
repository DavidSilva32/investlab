const weekMs = 7 * 24 * 60 * 60 * 1000;
const weeksShown = 8;
const saoPauloDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export type WeeklySignups = {
  weekStart: string;
  count: number;
};

function localMonday(timestamp: number) {
  // Encode the local calendar day as UTC solely for calendar arithmetic.
  const day = new Date(saoPauloDate.format(timestamp) + "T00:00:00Z");
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.getTime();
}

export function getAdminWeeklySignups(
  creationDates: readonly Date[],
  now: number,
): WeeklySignups[] {
  const current = localMonday(now);
  const first = current - (weeksShown - 1) * weekMs;
  const counts = Array<number>(weeksShown).fill(0);

  for (const date of creationDates) {
    const timestamp = date.getTime();
    if (!Number.isFinite(timestamp) || timestamp > now) continue;
    const index = (localMonday(timestamp) - first) / weekMs;
    if (index >= 0 && index < weeksShown) counts[index]++;
  }

  return counts.map((count, index) => ({
    weekStart: new Date(first + index * weekMs).toISOString().slice(0, 10),
    count,
  }));
}

import { expect, it } from "vitest";
import { getAdminWeeklySignups } from "@/lib/admin-weekly-signups";

it("returns eight zero-filled weeks ending in the current Brasília week", () => {
  const weeks = getAdminWeeklySignups([], Date.parse("2026-12-07T02:59:59Z"));
  expect(weeks).toHaveLength(8);
  expect(weeks.at(0)).toEqual({ weekStart: "2026-10-12", count: 0 });
  expect(weeks.at(-1)).toEqual({ weekStart: "2026-11-30", count: 0 });
  expect(weeks.every((week) => week.count === 0)).toBe(true);
});

it("uses Monday in Brasília, excludes old/future/invalid values and counts each account", () => {
  const weeks = getAdminWeeklySignups(
    [
      new Date("2026-10-19T02:59:59Z"),
      new Date("2026-10-19T03:00:00Z"),
      new Date("2026-12-07T02:59:59Z"),
      new Date("2026-12-07T03:00:00Z"),
      new Date("2026-12-07T03:00:00Z"),
      new Date("2026-12-07T03:00:01Z"),
      new Date(NaN),
    ],
    Date.parse("2026-12-07T03:00:00Z"),
  );
  expect(weeks.at(0)).toEqual({ weekStart: "2026-10-19", count: 1 });
  expect(weeks.at(-2)).toEqual({ weekStart: "2026-11-30", count: 1 });
  expect(weeks.at(-1)).toEqual({ weekStart: "2026-12-07", count: 2 });
  expect(weeks.reduce((sum, week) => sum + week.count, 0)).toBe(4);
});

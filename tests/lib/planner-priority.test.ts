import { describe, expect, it } from "vitest";
import { prioritizePlannerMeetings } from "@/lib/planner-priority";

describe("prioritizePlannerMeetings", () => {
  const row = (
    id: string,
    meetingDate?: string,
    acceptedAt: string | null = "2026-11-01",
  ) => ({ id, meetingDate, acceptedAt });
  const now = new Date("2026-12-11T01:00:00Z");
  const rank = (...rows: ReturnType<typeof row>[]) =>
    prioritizePlannerMeetings(rows, now).map(({ row: item, priority }) => [
      item.id,
      priority?.daysUntil ?? null,
    ]);

  it("prioritizes the next seven days using the São Paulo calendar", () => {
    expect(
      rank(
        row("sem data"),
        row("em sete dias", "2026-12-17"),
        row("amanhã", "2026-12-11"),
        row("hoje", "2026-12-10"),
        row("ontem", "2026-12-09"),
        row("em oito dias", "2026-12-18"),
        row("pendente", "2026-12-10", null),
      ),
    ).toEqual([
      ["hoje", 0],
      ["amanhã", 1],
      ["em sete dias", 7],
      ["sem data", null],
      ["ontem", null],
      ["em oito dias", null],
      ["pendente", null],
    ]);
  });

  it("ignores invalid dates and preserves relative order on ties", () => {
    expect(
      rank(
        row("formato inválido", "25/12/2026"),
        row("dia inválido", "2026-02-30"),
        row("primeiro", "2026-12-10"),
        row("segundo", "2026-12-10"),
      ),
    ).toEqual([
      ["primeiro", 0],
      ["segundo", 0],
      ["formato inválido", null],
      ["dia inválido", null],
    ]);
  });
});

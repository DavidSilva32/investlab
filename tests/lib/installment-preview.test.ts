import { describe, expect, it } from "vitest";
import { installmentPreview } from "@/lib/installment-preview";

describe("installmentPreview", () => {
  it("distributes remainder cents and crosses into the next year", () => {
    expect(installmentPreview(" 100,00 ", "3", "2026-12-31")).toEqual({
      totalCents: "10000",
      rows: [
        { date: "2026-12-31", cents: "3334" },
        { date: "2027-01-31", cents: "3333" },
        { date: "2027-02-28", cents: "3333" },
      ],
    });
  });

  it("does not carry the clamped day into later months", () => {
    expect(installmentPreview("12.3", "3", "2028-01-31")).toEqual({
      totalCents: "1230",
      rows: [
        { date: "2028-01-31", cents: "410" },
        { date: "2028-02-29", cents: "410" },
        { date: "2028-03-31", cents: "410" },
      ],
    });
    expect(installmentPreview("60", "60", "2026-04-30")).toMatchObject({
      totalCents: "6000",
    });
  });

  it.each([
    ["", "3", "2026-12-31", "amount"],
    ["-1", "3", "2026-12-31", "amount"],
    ["0", "3", "2026-12-31", "amount"],
    ["1,123", "3", "2026-12-31", "amount"],
    ["100", "", "2026-12-31", "count"],
    ["100", "1", "2026-12-31", "count"],
    ["100", "61", "2026-12-31", "count"],
    ["0,02", "3", "2026-12-31", "tooSmall"],
    ["100", "3", "", "date"],
    ["100", "3", "2026-02-29", "date"],
  ])("validates inputs %s %s %s", (amount, count, date, error) => {
    expect(installmentPreview(amount, count, date)).toEqual({ error });
  });
});

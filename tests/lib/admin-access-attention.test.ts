import { describe, expect, it } from "vitest";
import { classifyBetaDeadline } from "@/lib/admin-access-attention";

describe("classifyBetaDeadline", () => {
  const asOf = Date.parse("2026-01-01T12:00:00Z");
  it.each([
    [null, null],
    ["invalid", null],
    [new Date("2026-01-01T12:00:00Z"), "beta-vencido"],
    ["2026-01-08T12:00:00Z", "beta-a-vencer"],
    ["2026-01-08T12:00:00.001Z", null],
  ])("classifies %s with the server timestamp", (value, expected) => {
    expect(classifyBetaDeadline(value, asOf)).toBe(expected);
  });
});

import { expect, it } from "vitest";
import { achievedPercent } from "@/lib/achievement-progress";

it("floors precise progress, accepts zero, and caps amounts above the target", () => {
  expect(achievedPercent(0n, 8n)).toBe(0);
  expect(achievedPercent(7n, 8n)).toBe(87);
  expect(achievedPercent(8n, 8n)).toBe(100);
  expect(achievedPercent(9n, 8n)).toBe(100);
});

it("leaves unavailable/invalid amounts or thresholds unknown", () => {
  expect(achievedPercent(null, 8n)).toBeNull();
  expect(achievedPercent(-1n, 8n)).toBeNull();
  expect(achievedPercent(1n, 0n)).toBeNull();
});

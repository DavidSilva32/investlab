import type { AchievementCode } from "@/lib/achievement-catalog";

export type AchievementProgress = Partial<
  Record<AchievementCode, number | null>
>;

export function achievedPercent(
  recordedCents: bigint | null,
  thresholdCents: bigint,
): number | null {
  if (recordedCents === null || recordedCents < 0n || thresholdCents <= 0n)
    return null;
  return recordedCents >= thresholdCents
    ? 100
    : Number((recordedCents * 100n) / thresholdCents);
}

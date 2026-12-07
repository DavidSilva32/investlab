import { readRecordedWealthProgress } from "@/backend/repositories/portfolio-wealth-confirmation.repository";
import {
  achievementsAvailable,
  reserveAchievementRepository,
} from "@/backend/repositories/reserve-achievement.repository";
import { reserveVerifiedAwardRepository } from "@/backend/repositories/reserve-verified-award.repository";
import { requireDataOwnerId } from "@/infrastructure/auth/data-owner-context";
import { withApiRequestLogging } from "@/infrastructure/logging/api-request";
import {
  achievedPercent,
  type AchievementProgress,
} from "@/lib/achievement-progress";
import { wealthMilestoneTargets } from "@/lib/wealth-milestone-evidence";

export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };

export const GET = withApiRequestLogging(
  "GET",
  "/api/portfolio/achievements/collection",
  async (_request: Request) => {
    if (!achievementsAvailable())
      return Response.json({ items: [], progress: {} }, { headers });

    const owner = requireDataOwnerId();
    const items = await reserveAchievementRepository.collection();
    const unlocked = new Set(items.map(({ code }) => code));
    const progress: AchievementProgress = {};
    const lockedWealth = wealthMilestoneTargets.filter(
      ({ code }) => !unlocked.has(code),
    );
    const needsReserve = !unlocked.has("reserve-lighthouse");
    const [wealth, reserve] = await Promise.all([
      lockedWealth.length
        ? readRecordedWealthProgress(owner).catch(() => null)
        : null,
      needsReserve
        ? reserveVerifiedAwardRepository.readProgress().catch(() => null)
        : null,
    ]);
    for (const { code, cents } of lockedWealth)
      progress[code] = achievedPercent(wealth, cents);
    if (needsReserve) progress["reserve-lighthouse"] = reserve;

    return Response.json({ items, progress }, { headers });
  },
);

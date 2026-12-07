import { reconcileExistingWealthReviewForAchievements } from "@/backend/repositories/portfolio-wealth-confirmation.repository";
import { achievementsAvailable } from "@/backend/repositories/reserve-achievement.repository";
import { reserveVerifiedAwardRepository } from "@/backend/repositories/reserve-verified-award.repository";
import { getDataOwnerId } from "@/infrastructure/auth/data-owner-context";
import { withApiRequestLogging } from "@/infrastructure/logging/api-request";

export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
const path = "/api/portfolio/achievements/evaluate";

export const POST = withApiRequestLogging(
  "POST",
  path,
  async (request: Request) => {
    if (!achievementsAvailable())
      return Response.json({ earned: false }, { status: 404, headers });

    const owner = getDataOwnerId();
    if (!owner || request.headers.get("x-portfolio-expected-owner") !== owner)
      return Response.json({ earned: false }, { status: 403, headers });

    // Both evaluators use previously recorded evidence. Neither accepts client
    // amounts, scopes or dates, and a failure in one cannot suppress the other.
    const reserve = await reserveVerifiedAwardRepository
      .verify()
      .catch(() => null);
    const wealth = await reconcileExistingWealthReviewForAchievements(
      owner,
    ).catch(() => null);
    const earned = reserve?.status === "earned" || wealth?.earned === true;
    const status = !earned && (!reserve || !wealth) ? 503 : 200;
    return Response.json({ earned }, { status, headers });
  },
);

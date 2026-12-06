import {
  achievementsAvailable,
  reserveAchievementRepository,
} from "@/backend/repositories/reserve-achievement.repository";
import { withApiRequestLogging } from "@/infrastructure/logging/api-request";

export const runtime = "nodejs";

export const GET = withApiRequestLogging(
  "GET",
  "/api/portfolio/achievements/collection",
  async (_request: Request) => {
    const items = achievementsAvailable()
      ? await reserveAchievementRepository.collection()
      : [];
    return Response.json(
      { items },
      { headers: { "Cache-Control": "no-store" } },
    );
  },
);

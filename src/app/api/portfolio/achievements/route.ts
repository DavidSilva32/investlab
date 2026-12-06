import { z } from "zod";
import {
  achievementsAvailable,
  reserveAchievementRepository,
} from "@/backend/repositories/reserve-achievement.repository";
import { withApiRequestLogging } from "@/infrastructure/logging/api-request";

export const runtime = "nodejs";
const path = "/api/portfolio/achievements";
const privateHeaders = { "Cache-Control": "no-store" };
const delivery = z.object({ deliveryKey: z.string().uuid() }).strict();
const frame = z.object({ frameEnabled: z.boolean() }).strict();

export const GET = withApiRequestLogging(
  "GET",
  path,
  async (_request: Request) => {
    const status = achievementsAvailable()
      ? await reserveAchievementRepository.status()
      : { earned: false, pending: false, frameEnabled: false };
    return Response.json(status, { headers: privateHeaders });
  },
);

export const POST = withApiRequestLogging(
  "POST",
  path,
  async (request: Request) => {
    const parsed = delivery.safeParse(await request.json().catch(() => null));
    if (!parsed.success)
      return Response.json(
        { message: "Identificador de entrega inválido." },
        { status: 400, headers: privateHeaders },
      );
    const result = achievementsAvailable()
      ? await reserveAchievementRepository.claim(parsed.data.deliveryKey)
      : { achievement: null };
    return Response.json(result, { headers: privateHeaders });
  },
);

export const PATCH = withApiRequestLogging(
  "PATCH",
  path,
  async (request: Request) => {
    const parsed = frame.safeParse(await request.json().catch(() => null));
    if (!parsed.success)
      return Response.json(
        { message: "Preferência inválida." },
        { status: 400, headers: privateHeaders },
      );
    const result = achievementsAvailable()
      ? await reserveAchievementRepository.chooseFrame(parsed.data.frameEnabled)
      : null;
    if (!result)
      return Response.json(
        { message: "Conquista indisponível." },
        { status: 404, headers: privateHeaders },
      );
    return Response.json(result, { headers: privateHeaders });
  },
);

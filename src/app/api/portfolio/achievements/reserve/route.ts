import { achievementsAvailable } from "@/backend/repositories/reserve-achievement.repository";
import { reserveVerifiedAwardRepository } from "@/backend/repositories/reserve-verified-award.repository";
import { getDataOwnerId } from "@/infrastructure/auth/data-owner-context";
import { withApiRequestLogging } from "@/infrastructure/logging/api-request";

export const runtime = "nodejs";
const path = "/api/portfolio/achievements/reserve";
const headers = { "Cache-Control": "no-store" };

export const POST = withApiRequestLogging(
  "POST",
  path,
  async (request: Request) => {
    if (!achievementsAvailable())
      return Response.json(
        { message: "Verificação indisponível." },
        { status: 404, headers },
      );
    const owner = getDataOwnerId();
    if (!owner || request.headers.get("x-portfolio-expected-owner") !== owner)
      return Response.json(
        { message: "O acesso aos dados da carteira mudou." },
        { status: 403, headers },
      );

    try {
      return Response.json(await reserveVerifiedAwardRepository.verify(), {
        headers,
      });
    } catch {
      return Response.json(
        { message: "Não foi possível verificar o Farol agora." },
        { status: 503, headers },
      );
    }
  },
);

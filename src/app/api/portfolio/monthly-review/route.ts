import { z } from "zod";
import { confirmWealthReview } from "@/backend/repositories/portfolio-wealth-confirmation.repository";
import { achievementsAvailable } from "@/backend/repositories/reserve-achievement.repository";
import { hasAdminSupportViewCookie } from "@/backend/services/admin-support-view.service";
import { getDataOwnerId } from "@/infrastructure/auth/data-owner-context";
import { validFinanceReviewMonth } from "@/lib/finance-month-review";
import {
  getApiRequestId,
  withApiRequestLogging,
} from "@/infrastructure/logging/api-request";
import { ApplicationError } from "@/backend/errors/application-error";
import { portfolioController } from "@/backend/controllers/portfolio.controller";
import { logger } from "@/infrastructure/logging/logger";

export const runtime = "nodejs";

export const GET = withApiRequestLogging(
  "GET",
  "/api/portfolio/monthly-review",
  async function GET(request: Request) {
    const requestId = getApiRequestId(request);
    try {
      return await portfolioController.monthlyReview(request, requestId);
    } catch (error) {
      logger.error("portfolio_monthly_review_failed", { requestId, error });
      const status = error instanceof ApplicationError ? error.statusCode : 500;
      const message =
        error instanceof ApplicationError
          ? error.message
          : "Não foi possível consultar os fechamentos da carteira.";
      return Response.json(
        { message },
        { status, headers: { "x-request-id": requestId } },
      );
    }
  },
);

const statement = z.strictObject({
  period: z.string().refine(validFinanceReviewMonth),
  revision: z.string().regex(/^[a-f0-9]{64}$/),
  attestation: z.literal("none-known"),
});
const headers = { "Cache-Control": "no-store" };
export const POST = withApiRequestLogging(
  "POST",
  "/api/portfolio/monthly-review",
  async (request: Request) => {
    const owner = getDataOwnerId();
    if (
      !achievementsAvailable() ||
      hasAdminSupportViewCookie(request.headers) ||
      !owner ||
      request.headers.get("x-portfolio-expected-owner") !== owner
    )
      return Response.json(
        { message: "Verificação indisponível." },
        { status: 403, headers },
      );
    const parsed = statement.safeParse(await request.json().catch(() => null));
    if (!parsed.success)
      return Response.json(
        { message: "Escolha o fechamento e confirme o escopo." },
        { status: 400, headers },
      );
    try {
      const result = await confirmWealthReview(
        parsed.data.period,
        parsed.data.revision,
        getApiRequestId(request),
      );
      return result
        ? Response.json(result, { headers })
        : Response.json(
            {
              message:
                "Não há evidência suficiente ou o fechamento mudou. Revise as fontes.",
            },
            { status: 409, headers },
          );
    } catch {
      return Response.json(
        { message: "Não foi possível verificar agora. Tente novamente." },
        { status: 503, headers },
      );
    }
  },
);

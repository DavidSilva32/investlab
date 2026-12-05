import { screenerMarketController } from "@/backend/controllers/screener-market.controller";
import { stockAnalysisController } from "@/backend/controllers/stock-analysis.controller";
import { ApplicationError } from "@/backend/errors/application-error";
import { requireRole } from "@/infrastructure/auth/authorization";
import {
  getApiRequestId,
  withApiRequestLogging,
} from "@/infrastructure/logging/api-request";
import { logger } from "@/infrastructure/logging/logger";
import { isSameOrigin } from "@/lib/http/is-same-origin";

export const runtime = "nodejs";
export const maxDuration = 300;

const route = "/api/admin/data-sources/batch";

function response(
  body: Record<string, unknown>,
  requestId: string,
  status = 200,
) {
  return Response.json(
    { ...body, requestId },
    {
      status,
      headers: {
        "cache-control": "private, no-store",
        "x-request-id": requestId,
      },
    },
  );
}

async function refresh(
  source: "cvm" | "brapi",
  requestId: string,
  run: () => Promise<{
    updatedIssuers: number;
    attemptedIssuers: number;
    remainingIssuers: number;
  }>,
) {
  try {
    const result = await run();
    return {
      status: "checked" as const,
      attempted: result.attemptedIssuers,
      updated: result.updatedIssuers,
      hasPending: result.remainingIssuers > 0,
    };
  } catch (error) {
    if (error instanceof ApplicationError) {
      if (error.statusCode === 429) return { status: "limited" as const };
      if (error.statusCode === 409) return { status: "busy" as const };
    }
    logger.warn("admin_data_source_batch_failed", { source, requestId });
    return { status: "unavailable" as const };
  }
}

export const POST = withApiRequestLogging(
  "POST",
  route,
  async function POST(request: Request) {
    const requestId = getApiRequestId(request);
    if (!isSameOrigin(request)) {
      return response(
        { message: "Origem da solicitação não autorizada." },
        requestId,
        403,
      );
    }
    try {
      await requireRole("ADMIN", request.headers);
    } catch (error) {
      if (error instanceof ApplicationError) {
        return response(
          { message: error.message },
          requestId,
          error.statusCode,
        );
      }
      logger.error("admin_data_source_batch_auth_failed", { requestId });
      return response(
        { message: "Não foi possível iniciar a atualização." },
        requestId,
        503,
      );
    }

    // A single batch per source. The underlying services retain their shared
    // leases and limits; one provider failing must not stop the other.
    const [cvm, brapi] = await Promise.all([
      refresh("cvm", requestId, () =>
        stockAnalysisController.refreshDueFundamentals(requestId),
      ),
      refresh("brapi", requestId, () =>
        screenerMarketController.refresh(requestId),
      ),
    ]);
    return response({ cvm, brapi }, requestId);
  },
);

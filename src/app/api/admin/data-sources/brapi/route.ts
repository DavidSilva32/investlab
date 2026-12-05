import { screenerMarketController } from "@/backend/controllers/screener-market.controller";
import { ApplicationError } from "@/backend/errors/application-error";
import { DataSourceRefreshRepository } from "@/backend/repositories/data-source-refresh.repository";
import { requireRole } from "@/infrastructure/auth/authorization";
import {
  getApiRequestId,
  withApiRequestLogging,
} from "@/infrastructure/logging/api-request";
import { logger } from "@/infrastructure/logging/logger";
import { isSameOrigin } from "@/lib/http/is-same-origin";

export const runtime = "nodejs";
export const maxDuration = 120;
const route = "/api/admin/data-sources/brapi";
const source = new DataSourceRefreshRepository();

function reply(
  requestId: string,
  data: Record<string, unknown>,
  status = 200,
  retryAfter?: number,
) {
  return Response.json(
    { ...data, requestId },
    {
      status,
      headers: {
        "cache-control": "private, no-store",
        "x-request-id": requestId,
        ...(retryAfter === undefined
          ? {}
          : { "retry-after": String(retryAfter) }),
      },
    },
  );
}

function fail(requestId: string, error: unknown) {
  if (error instanceof ApplicationError) {
    return reply(
      requestId,
      { message: error.message },
      error.statusCode,
      error.retryAfterSeconds,
    );
  }
  logger.error("admin_brapi_refresh_request_failed", {
    requestId,
    errorType: error instanceof Error ? error.name : typeof error,
  });
  return reply(
    requestId,
    { message: "Não foi possível acessar a atualização da BRAPI." },
    503,
  );
}

export const GET = withApiRequestLogging(
  "GET",
  route,
  async function GET(request: Request) {
    const requestId = getApiRequestId(request);
    try {
      await requireRole("ADMIN", request.headers);
      return reply(requestId, { source: await source.getBrapiQuotesStatus() });
    } catch (error) {
      return fail(requestId, error);
    }
  },
);

export const POST = withApiRequestLogging(
  "POST",
  route,
  async function POST(request: Request) {
    const requestId = getApiRequestId(request);
    if (!isSameOrigin(request)) {
      return reply(
        requestId,
        { message: "Origem da solicitação não autorizada." },
        403,
      );
    }
    try {
      await requireRole("ADMIN", request.headers);
      const result = await screenerMarketController.refresh(requestId);
      return reply(requestId, {
        attemptedIssuers: result.attemptedIssuers,
        updatedIssuers: result.updatedIssuers,
      });
    } catch (error) {
      return fail(requestId, error);
    }
  },
);

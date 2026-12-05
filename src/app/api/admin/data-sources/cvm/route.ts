import { after } from "next/server";
import { z } from "zod";
import { ApplicationError } from "@/backend/errors/application-error";
import { DataSourceRefreshRepository } from "@/backend/repositories/data-source-refresh.repository";
import { stockAnalysisService } from "@/backend/services/stock-analysis.service";
import { requireRole } from "@/infrastructure/auth/authorization";
import {
  getApiRequestId,
  withApiRequestLogging,
} from "@/infrastructure/logging/api-request";
import { logger } from "@/infrastructure/logging/logger";
import { isSameOrigin } from "@/lib/http/is-same-origin";

export const runtime = "nodejs";
export const maxDuration = 300;

const route = "/api/admin/data-sources/cvm";
const command = z.strictObject({ ticker: z.string().trim().min(1).max(10) });
const source = new DataSourceRefreshRepository();

function failure(error: unknown, requestId: string) {
  if (error instanceof ApplicationError) {
    return json({ message: error.message }, requestId, error.statusCode);
  }
  logger.error("admin_cvm_refresh_request_failed", {
    requestId,
    errorType: error instanceof Error ? error.name : typeof error,
  });
  return json(
    { message: "Não foi possível acessar a atualização da CVM." },
    requestId,
    503,
  );
}

function json(
  body: Record<string, unknown>,
  requestId: string,
  status = 200,
  retryAfterSeconds?: number,
) {
  return Response.json(
    { ...body, requestId },
    {
      status,
      headers: {
        "cache-control": "private, no-store",
        "x-request-id": requestId,
        ...(retryAfterSeconds === undefined
          ? {}
          : { "retry-after": String(retryAfterSeconds) }),
      },
    },
  );
}

export const GET = withApiRequestLogging(
  "GET",
  route,
  async function GET(request: Request) {
    const requestId = getApiRequestId(request);
    try {
      await requireRole("ADMIN", request.headers);
      return json({ source: await source.getCvmStatementsStatus() }, requestId);
    } catch (error) {
      return failure(error, requestId);
    }
  },
);

export const POST = withApiRequestLogging(
  "POST",
  route,
  async function POST(request: Request) {
    const requestId = getApiRequestId(request);
    if (!isSameOrigin(request)) {
      return json(
        { message: "Origem da solicitação não autorizada." },
        requestId,
        403,
      );
    }
    try {
      await requireRole("ADMIN", request.headers);
      const result = command.safeParse(await request.json().catch(() => null));
      if (!result.success) {
        return json(
          { message: "Informe apenas o código da ação." },
          requestId,
          400,
        );
      }
      const { run, sourceBusy, state } =
        await stockAnalysisService.requestAdminFundamentalsRefreshByTicker(
          result.data.ticker,
          requestId,
        );
      if (!run) {
        if (sourceBusy) {
          const current = await source.getCvmStatementsStatus();
          const currentRetry = current?.retryAfter;
          if (currentRetry && currentRetry.getTime() > Date.now()) {
            return json(
              { message: "A CVM limitou novas consultas.", state },
              requestId,
              429,
              Math.ceil((currentRetry.getTime() - Date.now()) / 1000),
            );
          }
        }
        const message = sourceBusy
          ? "A CVM já está em atualização."
          : "Já existe uma atualização recente ou em andamento para essa empresa.";
        return json({ message, state }, requestId, 409);
      }
      after(run);
      return json({ state }, requestId, 202);
    } catch (error) {
      return failure(error, requestId);
    }
  },
);

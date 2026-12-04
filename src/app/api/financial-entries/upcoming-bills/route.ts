import { getFinancialBills } from "@/backend/services/financial-bills.service";
import {
  getApiRequestId,
  withApiRequestLogging,
} from "@/infrastructure/logging/api-request";
import { logger } from "@/infrastructure/logging/logger";

export const runtime = "nodejs";

export const GET = withApiRequestLogging(
  "GET",
  "/api/financial-entries/upcoming-bills",
  async function GET(request: Request) {
    try {
      return Response.json(await getFinancialBills(), {
        headers: { "Cache-Control": "no-store" },
      });
    } catch (error) {
      logger.warn("financial_bills_failed", {
        requestId: getApiRequestId(request),
        error,
      });
      return Response.json(
        { message: "Não foi possível carregar as contas." },
        { status: 500 },
      );
    }
  },
);

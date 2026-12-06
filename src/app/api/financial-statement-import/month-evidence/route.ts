import { loadFinanceImportEvidence } from "@/backend/repositories/finance-import-evidence.repository";
import {
  monthAfter,
  validFinanceReviewMonth,
} from "@/lib/finance-month-review";
import { withApiRequestLogging } from "@/infrastructure/logging/api-request";
import { logger } from "@/infrastructure/logging/logger";

export const runtime = "nodejs";

export const GET = withApiRequestLogging(
  "GET",
  "/api/financial-statement-import/month-evidence",
  async function GET(request: Request) {
    const month = new URL(request.url).searchParams.get("month") ?? "";
    const headers = { "Cache-Control": "no-store" };
    if (!validFinanceReviewMonth(month))
      return Response.json(
        { message: "Escolha um mês válido." },
        { status: 400, headers },
      );
    try {
      return Response.json(
        await loadFinanceImportEvidence(month, monthAfter(month)),
        { headers },
      );
    } catch (error) {
      logger.error("finance_import_evidence_failed", { error });
      return Response.json(
        { message: "Não foi possível confirmar as importações deste mês." },
        { status: 500, headers },
      );
    }
  },
);

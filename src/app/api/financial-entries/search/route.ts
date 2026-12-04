import {
  financialEntrySearchSchema,
  searchFinancialEntries,
} from "@/backend/services/financial-entry-search.service";
import { withApiRequestLogging } from "@/infrastructure/logging/api-request";
import { logger } from "@/infrastructure/logging/logger";
import { financialEntrySearchPath } from "@/lib/financial-entry-search";

export const runtime = "nodejs";

const headers = { "Cache-Control": "no-store" };

export const POST = withApiRequestLogging(
  "POST",
  financialEntrySearchPath,
  async function POST(request: Request) {
    const body: unknown = await request.json().catch(() => null);
    const parsed = financialEntrySearchSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json(
        { message: "Confira a descrição e os filtros da busca." },
        { headers, status: 400 },
      );
    }
    try {
      return Response.json(await searchFinancialEntries(parsed.data), {
        headers,
      });
    } catch {
      logger.warn("financial_entry_search_failed");
      return Response.json(
        { message: "Não foi possível buscar os lançamentos." },
        { headers, status: 500 },
      );
    }
  },
);

import { z } from "zod";
import { outsideSourceChoices } from "@/lib/financial-source-scope";
import {
  declareFinancialSourceScope,
  loadFinancialSourceScope,
} from "@/backend/repositories/financial-source-scope.repository";
import { achievementsAvailable } from "@/backend/repositories/reserve-achievement.repository";
import { getDataOwnerId } from "@/infrastructure/auth/data-owner-context";
import { withApiRequestLogging } from "@/infrastructure/logging/api-request";
import { validFinanceReviewMonth } from "@/lib/finance-month-review";
import { isEndedReviewMonth } from "@/lib/monthly-review-proof";
import { todayInSaoPaulo } from "@/lib/valuation-date";

export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
const failure = (status: number) =>
  Response.json(
    { message: "Não foi possível carregar as fontes conhecidas." },
    { status, headers },
  );

export const GET = withApiRequestLogging(
  "GET",
  "/api/finance-review/source-scope",
  async (request: Request) => {
    if (!achievementsAvailable()) return failure(404);
    const owner = getDataOwnerId();
    if (!owner || owner !== request.headers.get("x-finance-expected-owner"))
      return failure(403);
    const month = new URL(request.url).searchParams.get("month");
    if (
      !month ||
      !validFinanceReviewMonth(month) ||
      !isEndedReviewMonth(month, todayInSaoPaulo())
    )
      return failure(400);
    try {
      return Response.json(await loadFinancialSourceScope(month), { headers });
    } catch {
      return failure(503);
    }
  },
);

const declaration = z.strictObject({
  month: z.string().refine(validFinanceReviewMonth),
  revision: z.string().regex(/^[a-f0-9]{64}$/),
  outsideSources: z.enum(outsideSourceChoices),
});
export const POST = withApiRequestLogging(
  "POST",
  "/api/finance-review/source-scope",
  async (request: Request) => {
    if (!achievementsAvailable()) return failure(404);
    const owner = getDataOwnerId();
    if (!owner || owner !== request.headers.get("x-finance-expected-owner"))
      return failure(403);
    const input = declaration.safeParse(await request.json().catch(() => null));
    if (
      !input.success ||
      !isEndedReviewMonth(input.data.month, todayInSaoPaulo())
    )
      return Response.json(
        { message: "Escolha um mês encerrado e informe se há outras fontes." },
        { status: 400, headers },
      );
    try {
      const result = await declareFinancialSourceScope(
        input.data.month,
        input.data.revision,
        input.data.outsideSources,
      );
      return result
        ? Response.json(result, { headers })
        : Response.json(
            {
              message:
                "A lista mudou. Confira as fontes atualizadas antes de salvar.",
            },
            { status: 409, headers },
          );
    } catch {
      return Response.json(
        { message: "Não foi possível salvar a declaração." },
        { status: 503, headers },
      );
    }
  },
);

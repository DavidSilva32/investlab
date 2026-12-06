import { z } from "zod";
import {
  confirmPaidEssentialReview,
  getPaidEssentialReview,
} from "@/backend/repositories/financial-paid-essential.repository";
import { achievementsAvailable } from "@/backend/repositories/reserve-achievement.repository";
import { getDataOwnerId } from "@/infrastructure/auth/data-owner-context";
import { withApiRequestLogging } from "@/infrastructure/logging/api-request";
import { validFinanceReviewMonth } from "@/lib/finance-month-review";
import { isEndedReviewMonth } from "@/lib/monthly-review-proof";
import { essentialExpenseChoices } from "@/lib/paid-essential-expense-review";
import { todayInSaoPaulo } from "@/lib/valuation-date";

export const runtime = "nodejs";
const path = "/api/finance-review/paid-essentials";
const headers = { "Cache-Control": "no-store" };
const message = (message: string, status: number) =>
  Response.json({ message }, { headers, status });
const sameOwner = (request: Request) => {
  const owner = getDataOwnerId();
  return Boolean(
    owner && owner === request.headers.get("x-finance-expected-owner"),
  );
};
const monthSchema = z
  .string()
  .refine(validFinanceReviewMonth)
  .refine((month) => isEndedReviewMonth(month, todayInSaoPaulo()));
const confirmation = z.strictObject({
  month: monthSchema,
  revision: z.string().regex(/^[a-f0-9]{64}$/),
  choices: z
    .array(
      z.strictObject({
        entryId: z.uuid(),
        classification: z.enum(essentialExpenseChoices),
      }),
    )
    .min(1)
    .max(6000),
});
export const GET = withApiRequestLogging(
  "GET",
  path,
  async (request: Request) => {
    if (!achievementsAvailable())
      return message("A classificação ainda não está disponível.", 404);
    if (!sameOwner(request)) return message("A sessão mudou.", 403);
    const month = monthSchema.safeParse(
      new URL(request.url).searchParams.get("month"),
    );
    if (!month.success) return message("Escolha um mês encerrado.", 400);
    try {
      return Response.json(await getPaidEssentialReview(month.data), {
        headers,
      });
    } catch {
      return message("Não foi possível verificar as despesas.", 503);
    }
  },
);
export const POST = withApiRequestLogging(
  "POST",
  path,
  async (request: Request) => {
    if (!achievementsAvailable())
      return message("A classificação ainda não está disponível.", 404);
    if (!sameOwner(request)) return message("A sessão mudou.", 403);
    const input = confirmation.safeParse(
      await request.json().catch(() => null),
    );
    if (!input.success)
      return message("Classifique as despesas do mês encerrado.", 400);
    try {
      const review = await confirmPaidEssentialReview(
        input.data.month,
        input.data.revision,
        input.data.choices,
      );
      return review
        ? Response.json(review, { headers })
        : message(
            "Os lançamentos mudaram. Reabra a classificação e confira novamente.",
            409,
          );
    } catch {
      return message("Não foi possível confirmar as despesas.", 503);
    }
  },
);

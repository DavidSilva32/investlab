import { z } from "zod";
import { monthlyContributionRepository } from "@/backend/repositories/monthly-contribution.repository";
import { getDataOwnerId } from "@/infrastructure/auth/data-owner-context";
import { withApiRequestLogging } from "@/infrastructure/logging/api-request";
import { validFinanceReviewMonth } from "@/lib/finance-month-review";
import {
  isContributionAmount,
  isContributionMonthEditable,
} from "@/lib/monthly-contribution";

export const runtime = "nodejs";
const path = "/api/finance-review/contribution/target";
const headers = { "Cache-Control": "no-store" };
const monthField = z.string().refine(validFinanceReviewMonth);
const fields = z.strictObject({
  month: monthField,
  amountCents: z.string().refine(isContributionAmount),
});
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers });
const invalid = () =>
  json({ message: "Informe um mês e um valor válidos." }, 400);
const unavailable = () =>
  json({ message: "Não foi possível concluir agora. Tente novamente." }, 503);
const forbidden = () =>
  json({ message: "O acesso aos dados financeiros mudou." }, 403);
function matchesOwner(request: Request) {
  const owner = getDataOwnerId();
  return (
    owner !== null && owner === request.headers.get("x-finance-expected-owner")
  );
}

export const GET = withApiRequestLogging(
  "GET",
  path,
  async (request: Request) => {
    if (!matchesOwner(request)) return forbidden();
    const month = monthField.safeParse(
      new URL(request.url).searchParams.get("month"),
    );
    if (!month.success) return invalid();
    try {
      return json({
        target: await monthlyContributionRepository.readTarget(month.data),
      });
    } catch {
      return unavailable();
    }
  },
);

export const PUT = withApiRequestLogging(
  "PUT",
  path,
  async (request: Request) => {
    if (!matchesOwner(request)) return forbidden();
    if (
      request.headers.get("content-type")?.split(";")[0] !== "application/json"
    )
      return json({ message: "Formato de dados inválido." }, 415);
    const input = fields.safeParse(await request.json().catch(() => null));
    if (!input.success || !isContributionMonthEditable(input.data.month))
      return invalid();
    try {
      return json({
        target: await monthlyContributionRepository.saveTarget(
          input.data.month,
          input.data.amountCents,
        ),
      });
    } catch {
      return unavailable();
    }
  },
);

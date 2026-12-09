import {
  readMonthlyImportReceipt,
  readMonthlyImportReview,
} from "@/backend/repositories/monthly-import-review.repository";
import { withApiRequestLogging } from "@/infrastructure/logging/api-request";
import { validFinanceReviewMonth } from "@/lib/finance-month-review";
export const runtime = "nodejs";
const path = "/api/finance-review/import-changes";
const options = { headers: { "Cache-Control": "no-store" } };
const notFound = () =>
  Response.json(
    { message: "Recibo não encontrado." },
    { ...options, status: 404 },
  );
const handle = (mark: boolean) => async (request: Request) => {
  const params = new URL(request.url).searchParams;
  const month = params.get("month") ?? "";
  if (!validFinanceReviewMonth(month))
    return Response.json(
      { message: "Escolha um mês válido." },
      { ...options, status: 400 },
    );
  const receipt = params.get("receipt");
  if (!mark && receipt !== null) {
    const id = Number(receipt);
    if (!/^[1-9]\d*$/.test(receipt) || !Number.isSafeInteger(id))
      return notFound();
    const result = await readMonthlyImportReceipt(month, id);
    return result ? Response.json(result, options) : notFound();
  }
  const snapshot = mark ? params.get("snapshot") : null;
  if (mark && !/^[a-f0-9]{64}$/.test(snapshot ?? ""))
    return Response.json(
      { message: "Atualize a revisão antes de marcar." },
      { ...options, status: 400 },
    );
  const result = await readMonthlyImportReview(month, snapshot);
  return result
    ? Response.json(result, options)
    : Response.json(
        {
          message:
            "Há uma atualização na revisão. Atualize a lista e confira antes de marcar.",
        },
        { ...options, status: 409 },
      );
};
export const GET = withApiRequestLogging("GET", path, handle(false));
export const POST = withApiRequestLogging("POST", path, handle(true));

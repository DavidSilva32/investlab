import { z } from "zod";
import { financialCategoryBudgetRepository as repository } from "@/backend/repositories/financial-category-budget.repository";
import { financialRepository } from "@/backend/repositories/financial.repository";
import { withApiRequestLogging } from "@/infrastructure/logging/api-request";
import { isSameOrigin } from "@/lib/http/is-same-origin";

export const runtime = "nodejs";

const path = "/api/financial-categories/budgets";
const headers = { "cache-control": "private, no-store" };
const monthSchema = z.string().regex(/^(19\d{2}|[2-9]\d{3})-(0[1-9]|1[0-2])$/);
const keySchema = z.object({ month: monthSchema, categoryId: z.uuid() });
const editSchema = keySchema.extend({
  amount: z
    .string()
    .regex(/^\d{1,12}\.\d{2}$/)
    .refine((value) => Number(value) > 0),
});

function error(message: string, status: number) {
  return Response.json({ message }, { status, headers });
}

export const GET = withApiRequestLogging(
  "GET",
  path,
  async (request: Request) => {
    const month = monthSchema.safeParse(
      new URL(request.url).searchParams.get("month"),
    );
    if (!month.success) return error("Informe um mês válido.", 400);
    const budgets = await repository.list(`${month.data}-01`);
    return Response.json({ budgets }, { headers });
  },
);

export const PUT = withApiRequestLogging(
  "PUT",
  path,
  async (request: Request) => {
    if (!isSameOrigin(request))
      return error("Origem da solicitação não autorizada.", 403);
    const payload = editSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!payload.success)
      return error(
        "Escolha uma categoria e informe um limite maior que zero.",
        400,
      );

    const { month, categoryId, amount } = payload.data;
    const categories = await financialRepository.listCategories();
    if (
      !categories.some(
        (category) =>
          category.id === categoryId &&
          category.kind === "EXPENSE" &&
          category.active,
      )
    )
      return error("Escolha uma categoria de despesa ativa.", 422);

    await repository.save(`${month}-01`, { categoryId, amount });
    return Response.json({ ok: true }, { headers });
  },
);

export const DELETE = withApiRequestLogging(
  "DELETE",
  path,
  async (request: Request) => {
    if (!isSameOrigin(request))
      return error("Origem da solicitação não autorizada.", 403);
    const payload = keySchema.safeParse(await request.json().catch(() => null));
    if (!payload.success)
      return error("Escolha uma categoria e um mês válido.", 400);
    await repository.remove(
      `${payload.data.month}-01`,
      payload.data.categoryId,
    );
    return Response.json({ ok: true }, { headers });
  },
);

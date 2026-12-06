import { z } from "zod";
import { financialMonthReviewRepository } from "@/backend/repositories/financial-month-review.repository";
import { achievementsAvailable } from "@/backend/repositories/reserve-achievement.repository";
import { getDataOwnerId } from "@/infrastructure/auth/data-owner-context";
import { withApiRequestLogging } from "@/infrastructure/logging/api-request";
import { validFinanceReviewMonth } from "@/lib/finance-month-review";

export const runtime = "nodejs";
const path = "/api/finance-review";
const headers = { "Cache-Control": "no-store" };
const monthSchema = z.string().refine(validFinanceReviewMonth);
const fields = z.object({
  month: monthSchema,
  account: z.string().trim().min(1).max(80),
  openingBalance: z.string().max(30),
  closingBalance: z.string().max(30),
});
const cancelledForOwner = (request: Request) => {
  const expected = request.headers.get("x-finance-expected-owner");
  return expected !== null && expected !== getDataOwnerId();
};
const blocked = (reason: string) =>
  Response.json({ status: "blocked", reason }, { headers });
const unavailable = () =>
  blocked("A confirmação da conferência ainda não está disponível.");

export const GET = withApiRequestLogging(
  "GET",
  path,
  async (request: Request) => {
    if (!achievementsAvailable()) return unavailable();
    if (cancelledForOwner(request))
      return Response.json(
        { status: "blocked", reason: "O acesso aos dados financeiros mudou." },
        { status: 403, headers },
      );
    const params = new URL(request.url).searchParams;
    const month = monthSchema.safeParse(params.get("month"));
    const account = z
      .string()
      .trim()
      .min(1)
      .max(80)
      .optional()
      .safeParse(params.get("account") ?? undefined);
    if (!month.success) return blocked("Escolha um mês válido.");
    if (!account.success) return blocked("Escolha uma conta válida.");
    return Response.json(
      await (account.data === undefined
        ? financialMonthReviewRepository.status(month.data)
        : financialMonthReviewRepository.status(month.data, account.data)),
      { headers },
    );
  },
);
export const POST = withApiRequestLogging(
  "POST",
  path,
  async (request: Request) => {
    if (!achievementsAvailable()) return unavailable();
    if (cancelledForOwner(request))
      return Response.json(
        { status: "blocked", reason: "O acesso aos dados financeiros mudou." },
        { status: 403, headers },
      );
    const form = await request.formData().catch(() => null);
    if (!form) return blocked("Escolha o arquivo original do extrato.");
    const input = fields.safeParse({
      month: form.get("month"),
      account: form.get("account"),
      openingBalance: form.get("openingBalance"),
      closingBalance: form.get("closingBalance"),
    });
    const statement = form.get("statement");
    if (
      !input.success ||
      !(statement instanceof File) ||
      statement.size === 0 ||
      statement.size > 4 * 1024 * 1024
    )
      return blocked(
        "Informe a conta, os saldos e um arquivo original de até 4 MB.",
      );
    try {
      return Response.json(
        await financialMonthReviewRepository.confirm({
          ...input.data,
          statement: {
            name: statement.name,
            buffer: Buffer.from(await statement.arrayBuffer()),
          },
        }),
        { headers },
      );
    } catch {
      // Do not log statement contents, account names or balance inputs.
      return Response.json(
        {
          status: "blocked",
          reason: "Não foi possível confirmar agora. Tente novamente.",
        },
        { status: 503, headers },
      );
    }
  },
);

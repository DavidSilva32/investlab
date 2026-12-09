import { z } from "zod";
import { getAuthenticatedUser } from "@/infrastructure/auth/authorization";
import { requireDataOwnerId } from "@/infrastructure/auth/data-owner-context";
import { withApiRequestLogging } from "@/infrastructure/logging/api-request";
import { plannerRepository } from "@/backend/repositories/planner.repository";

export const runtime = "nodejs";
const route = "/api/planner-consent";
const code = z.string().regex(/^[A-Za-z0-9_-]{32}$/);
const fields = z.discriminatedUnion("action", [
  z.object({ action: z.literal("preview"), code }),
  z.object({ action: z.literal("accept"), code, consent: z.literal(true) }),
  z.object({
    action: z.literal("contact"),
    email: z.string().trim().max(254).pipe(z.email()).nullable(),
    whatsapp: z
      .string()
      .regex(/^[1-9][0-9]{9,14}$/)
      .nullable(),
  }),
]);
const headers = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
};
const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers });
const unavailable = () =>
  json({ message: "Não foi possível concluir agora. Tente novamente." }, 503);
const notFound = () =>
  json({ message: "Convite ou vínculo não encontrado." }, 404);
const invalid = () => json({ message: "Confira os dados informados." }, 400);
const isJSON = (request: Request) =>
  request.headers.get("content-type")?.split(";")[0] === "application/json";
const unexpectedFormat = () =>
  json({ message: "Formato de dados inválido." }, 415);

export const GET = withApiRequestLogging(
  "GET",
  route,
  async (_request: Request) => {
    try {
      return json(await plannerRepository.listConsent(requireDataOwnerId()));
    } catch {
      return unavailable();
    }
  },
);
export const POST = withApiRequestLogging(
  "POST",
  route,
  async (request: Request) => {
    const actor = requireDataOwnerId();
    if (!isJSON(request)) return unexpectedFormat();
    const input = fields.safeParse(await request.json().catch(() => null));
    if (!input.success) return invalid();
    try {
      const data = input.data;
      const user = await getAuthenticatedUser(request.headers);
      if (!user || user.id !== actor || user.accountStatus !== "ACTIVE")
        return json({ message: "Use sua própria conta ativa." }, 403);
      if (data.action === "contact") {
        await plannerRepository.setContact(actor, {
          email: data.email,
          whatsapp: data.whatsapp,
        });
        return json({ ok: true });
      }
      const invitation = await plannerRepository.previewInvite(
        user.email,
        data.code,
      );
      if (!invitation) return notFound();
      if (data.action === "preview") return json(invitation);
      return (await plannerRepository.accept(actor, user.email, data.code))
        .length
        ? json({ ok: true })
        : notFound();
    } catch {
      return unavailable();
    }
  },
);
export const DELETE = withApiRequestLogging(
  "DELETE",
  route,
  async (request: Request) => {
    const actor = requireDataOwnerId();
    if (!isJSON(request)) return unexpectedFormat();
    const parsed = z
      .object({ id: z.uuid() })
      .safeParse(await request.json().catch(() => null));
    if (!parsed.success) return invalid();
    try {
      return (await plannerRepository.revoke(actor, parsed.data.id, "client"))
        .length
        ? json({ ok: true })
        : notFound();
    } catch {
      return unavailable();
    }
  },
);

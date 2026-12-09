import { z } from "zod";
import { eq } from "drizzle-orm";
import {
  requireDataOwnerId,
  runWithDataOwner,
} from "@/infrastructure/auth/data-owner-context";
import { getAuthenticatedUser } from "@/infrastructure/auth/authorization";
import { withApiRequestLogging } from "@/infrastructure/logging/api-request";
import { plannerRepository } from "@/backend/repositories/planner.repository";
import { portfolioService } from "@/backend/services/portfolio.service";
import {
  plannerClientLinks,
  authUsers,
} from "@/infrastructure/database/schema";
import { getDatabaseClient } from "@/infrastructure/database/client";
import { ApplicationError } from "@/backend/errors/application-error";
import { plannerMeetingSummary } from "@/lib/planner-summary";

export const runtime = "nodejs";
const path = "/api/planner";
const idSchema = z.uuid();
const codeSchema = z.string().regex(/^[A-Za-z0-9_-]{32}$/);
const inputSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("invite"),
    email: z.string().trim().max(254).pipe(z.email()),
  }),
  z.object({ action: z.literal("preview"), code: codeSchema }),
  z.object({
    action: z.literal("accept"),
    code: codeSchema,
    consent: z.literal(true),
  }),
  z.object({ action: z.literal("review"), id: idSchema }),
  z.object({
    action: z.literal("meeting"),
    id: idSchema,
    date: z.iso.date().nullable(),
  }),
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
const json = (input: unknown, status = 200) =>
  Response.json(input, { status, headers });
const notFound = () =>
  json({ message: "Vínculo não encontrado ou sem autorização." }, 404);
const unavailable = () =>
  json({ message: "Não foi possível concluir agora. Tente novamente." }, 503);
const unexpectedFormat = () =>
  json({ message: "Formato de dados inválido." }, 415);
const invalid = () => json({ message: "Confira os dados informados." }, 400);
const isJSON = (request: Request) =>
  request.headers.get("content-type")?.split(";")[0] === "application/json";

async function readClient(actor: string, id: string, save = false) {
  return plannerRepository.withAuthorizedClient(
    actor,
    id,
    async (client, tx) => {
      const { name, email, whatsapp, lastReview, meetingDate } = client;
      const [review, goals] = await runWithDataOwner(
        client.clientId,
        async () =>
          [
            await portfolioService.getMonthlyReview(
              null,
              undefined,
              false,
              undefined,
              tx,
            ),
            await plannerRepository.listGoals(client.clientId, tx),
          ] as const,
      );
      const snapshot = review.current;
      const complete =
        review.history.find((point) => point.period === review.selectedPeriod)
          ?.completeness === "complete";
      const current = snapshot
        ? {
            referenceDate: snapshot.referenceDate,
            savedAt: new Date().toISOString(),
            complete,
            knownValueCents: snapshot.knownValueCents,
          }
        : null;
      if (save) {
        if (!current)
          throw new ApplicationError(
            "Não há posição para registrar nesta revisão.",
            422,
          );
        await tx
          .update(plannerClientLinks)
          .set({ lastReview: current })
          .where(eq(plannerClientLinks.id, id));
      }
      const previous = save ? current : lastReview;
      return {
        name,
        email,
        whatsapp,
        meetingDate,
        current,
        previous,
        sourceReferences: snapshot?.sourceReferences ?? [],
        goals,
        positionCount: snapshot?.positionCount ?? null,
        draft: plannerMeetingSummary({
          name,
          current,
          previous,
          sources: snapshot?.sources ?? [],
          goals,
        }),
      };
    },
  );
}

export const GET = withApiRequestLogging(
  "GET",
  path,
  async (request: Request) => {
    const actor = requireDataOwnerId();
    try {
      const id = new URL(request.url).searchParams.get("id");
      if (id === null) return json(await plannerRepository.list(actor));
      if (!idSchema.safeParse(id).success) return notFound();
      const record = await readClient(actor, id);
      return record ? json(record) : notFound();
    } catch {
      return unavailable();
    }
  },
);

export const POST = withApiRequestLogging(
  "POST",
  path,
  async (request: Request) => {
    const actor = requireDataOwnerId();
    if (!isJSON(request)) return unexpectedFormat();
    const input = inputSchema.safeParse(await request.json().catch(() => null));
    if (!input.success) return invalid();
    const { data } = input;
    try {
      switch (data.action) {
        case "invite":
        case "preview":
        case "accept": {
          const user = await getAuthenticatedUser(request.headers);
          if (!user || user.id !== actor || user.accountStatus !== "ACTIVE")
            return json({ message: "Use sua própria conta ativa." }, 403);
          const [owner] = await getDatabaseClient()
            .select({ email: authUsers.email })
            .from(authUsers)
            .where(eq(authUsers.id, actor));
          if (!owner) return notFound();
          if (data.action === "invite")
            return json(
              await plannerRepository.invite(actor, data.email, owner.email),
              201,
            );
          const invitation = await plannerRepository.previewInvite(
            owner.email,
            data.code,
          );
          if (!invitation) return notFound();
          if (data.action === "preview") return json(invitation);
          return (await plannerRepository.accept(actor, owner.email, data.code))
            .length
            ? json({ ok: true })
            : notFound();
        }
        case "review": {
          const record = await readClient(actor, data.id, true);
          return record ? json(record) : notFound();
        }
        case "meeting": {
          const updated = await plannerRepository.withAuthorizedClient(
            actor,
            data.id,
            async (_client, tx) => {
              await tx
                .update(plannerClientLinks)
                .set({ meetingDate: data.date })
                .where(eq(plannerClientLinks.id, data.id));
              return true;
            },
          );
          return updated ? json({ ok: true }) : notFound();
        }
        case "contact":
          await plannerRepository.setContact(actor, {
            email: data.email,
            whatsapp: data.whatsapp,
          });
          return json({ ok: true });
      }
    } catch (error) {
      if (error instanceof ApplicationError)
        return json({ message: error.message }, error.statusCode);
      return unavailable();
    }
  },
);

// Revoking consent remains possible after the beta access expires.
export const DELETE = withApiRequestLogging(
  "DELETE",
  path,
  async (request: Request) => {
    const actor = requireDataOwnerId();
    if (!isJSON(request)) return unexpectedFormat();
    const parsed = z
      .object({ id: idSchema })
      .safeParse(await request.json().catch(() => null));
    if (!parsed.success) return invalid();
    try {
      return (await plannerRepository.revoke(actor, parsed.data.id)).length
        ? json({ ok: true })
        : notFound();
    } catch {
      return unavailable();
    }
  },
);

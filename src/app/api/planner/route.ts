import { randomUUID } from "node:crypto";
import { z } from "zod";
import { eq } from "drizzle-orm";
import {
  requireDataOwnerId,
  runWithDataOwner,
} from "@/infrastructure/auth/data-owner-context";
import { getAuthenticatedUser } from "@/infrastructure/auth/authorization";
import { withApiRequestLogging } from "@/infrastructure/logging/api-request";
import { plannerRepository } from "@/backend/repositories/planner.repository";
import { monthlyContributionRepository } from "@/backend/repositories/monthly-contribution.repository";
import {
  contributionMonthNow,
  plannerContributionComparison,
} from "@/lib/monthly-contribution";
import {
  compareContributionTarget,
  plannerActionRoles,
  plannerReference,
} from "@/lib/planner-phase-two";
import { portfolioService } from "@/backend/services/portfolio.service";
import {
  plannerClientLinks,
  authUsers,
} from "@/infrastructure/database/schema";
import { getDatabaseClient } from "@/infrastructure/database/client";
import { ApplicationError } from "@/backend/errors/application-error";
import type { ObservedAllocation } from "@/backend/services/monthly-portfolio-review";
import {
  comparePlannerGoalProgress,
  plannerMeetingSummary,
} from "@/lib/planner-summary";

import { MEETING_SUMMARY_MAX_LENGTH } from "@/lib/planner-meeting-summary-limit";

export const runtime = "nodejs";
const path = "/api/planner";
const idSchema = z.uuid();
const privateActionItem = z.strictObject({
  text: z.string().trim().min(1).max(280),
  dueDate: z.iso.date().nullable(),
  completed: z.boolean(),
  responsible: z.enum(plannerActionRoles).nullable(),
});
const inputSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("invite"),
    email: z.string().trim().max(254).pipe(z.email()),
  }),
  z.object({ action: z.literal("review"), id: idSchema }),
  z.strictObject({
    action: z.literal("save-next-action"),
    id: idSchema,
    next: z.strictObject({
      text: z.string().trim().min(1).max(280),
      dueDate: z.iso.date().nullable(),
      completed: z.boolean(),
    }),
  }),
  z.strictObject({
    action: z.literal("save-next-actions"),
    id: idSchema,
    expectedRevision: z.uuid().nullable(),
    next: privateActionItem.extend({
      additional: z.array(privateActionItem).max(2),
    }),
  }),
  z.strictObject({
    action: z.literal("archive-meeting-summary"),
    id: idSchema,
    summary: z.string().trim().min(1).max(MEETING_SUMMARY_MAX_LENGTH),
  }),
  z.object({
    action: z.literal("meeting"),
    id: idSchema,
    date: z.iso.date().nullable(),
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
const noPlanner = () =>
  json({ message: "Acesso restrito a planejadores autorizados." }, 403);
const invalid = () => json({ message: "Confira os dados informados." }, 400);
const isJSON = (request: Request) =>
  request.headers.get("content-type")?.split(";")[0] === "application/json";

async function readClient(actor: string, id: string, save = false) {
  return plannerRepository.withAuthorizedClient(
    actor,
    id,
    async (client, tx) => {
      const { name, email, whatsapp, lastReview, meetingDate } = client;
      let allocation: ObservedAllocation = [];
      const contributionMonth = contributionMonthNow();
      const [review, goals, contribution, target] = await runWithDataOwner(
        client.clientId,
        async () =>
          [
            await portfolioService.getMonthlyReview(
              null,
              undefined,
              false,
              undefined,
              tx,
              (data) => {
                allocation = data;
              },
            ),
            await plannerRepository.listGoals(client.clientId, tx),
            await monthlyContributionRepository.read(contributionMonth, tx),
            await monthlyContributionRepository.readTarget(
              contributionMonth,
              tx,
            ),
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
            allocation,
            goalObservations: goals.map(
              ({ id, progressCents, observedOn }) => ({
                id,
                progressCents,
                observedOn,
              }),
            ),
            knownValueCents: snapshot.knownValueCents,
          }
        : null;
      let baseline = lastReview;
      if (save) {
        if (!current)
          throw new ApplicationError(
            "Não há posição para registrar nesta revisão.",
            422,
          );
        const referenceMonth = current.referenceDate.slice(0, 7);
        const contributionAtReview =
          referenceMonth === contributionMonth
            ? contribution
            : await runWithDataOwner(client.clientId, () =>
                monthlyContributionRepository.read(referenceMonth, tx),
              );
        baseline = { ...current, contributionAtReview };
        await tx
          .update(plannerClientLinks)
          .set({ lastReview: baseline })
          .where(eq(plannerClientLinks.id, id));
      }
      const previous = save ? current : lastReview;
      const publicPoint = (point: typeof previous) =>
        point
          ? {
              referenceDate: point.referenceDate,
              savedAt: point.savedAt,
              complete: point.complete,
              allocation: point.allocation,
              knownValueCents: point.knownValueCents,
            }
          : null;
      return {
        name,
        email,
        whatsapp,
        meetingDate,
        nextAction: client.privateNextAction ?? null,
        meetingHistory: client.privateMeetingHistory ?? [],
        contributionMonth,
        contribution,
        monthlyTarget: compareContributionTarget(
          contributionMonth,
          target,
          contribution,
        ),
        reference: plannerReference(snapshot?.sourceReferences ?? []),
        contributionComparison: plannerContributionComparison(
          contributionMonth,
          contribution,
          baseline,
        ),
        current: publicPoint(current),
        previous: publicPoint(previous),
        sourceReferences: snapshot?.sourceReferences ?? [],
        goals: goals.map(({ id, ...goal }) => ({
          ...goal,
          progressChangeCents: comparePlannerGoalProgress(
            { id, ...goal },
            previous?.goalObservations,
          ),
        })),
        positionCount: snapshot?.positionCount ?? null,
        draft: plannerMeetingSummary({
          name,
          current,
          previous,
          sources: snapshot?.sourceReferences ?? [],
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
      if (!(await plannerRepository.canUseWorkspace(actor))) return noPlanner();
      const id = new URL(request.url).searchParams.get("id");
      if (id === null)
        return json(await plannerRepository.listWorkspace(actor));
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
    const allowed = await plannerRepository
      .canUseWorkspace(actor)
      .catch(() => null);
    if (allowed === null) return unavailable();
    if (!allowed) return noPlanner();
    if (!isJSON(request)) return unexpectedFormat();
    const input = inputSchema.safeParse(await request.json().catch(() => null));
    if (!input.success) return invalid();
    const { data } = input;
    try {
      switch (data.action) {
        case "invite": {
          const user = await getAuthenticatedUser(request.headers);
          if (!user || user.id !== actor || user.accountStatus !== "ACTIVE")
            return json({ message: "Use sua própria conta ativa." }, 403);
          const [owner] = await getDatabaseClient()
            .select({ email: authUsers.email })
            .from(authUsers)
            .where(eq(authUsers.id, actor));
          if (!owner) return notFound();
          return json(
            await plannerRepository.invite(actor, data.email, owner.email),
            201,
          );
        }
        case "review": {
          const record = await readClient(actor, data.id, true);
          return record ? json(record) : notFound();
        }
        case "save-next-action":
        case "save-next-actions":
        case "archive-meeting-summary": {
          const revision =
            data.action === "archive-meeting-summary" ? null : randomUUID();
          const updated = await plannerRepository.withAuthorizedClient(
            actor,
            data.id,
            async (client, tx) => {
              const previous = client.privateNextAction;
              if (
                data.action === "save-next-actions" &&
                (previous?.revision ?? null) !== data.expectedRevision
              )
                return "stale" as const;
              const values =
                data.action === "save-next-actions"
                  ? {
                      privateNextAction: {
                        ...data.next,
                        revision: revision!,
                      },
                    }
                  : data.action === "save-next-action"
                    ? {
                        privateNextAction: {
                          ...previous,
                          ...data.next,
                          revision: revision!,
                        },
                      }
                    : {
                        privateMeetingHistory: [
                          {
                            id: randomUUID(),
                            savedAt: new Date().toISOString(),
                            summary: data.summary,
                            nextAction: client.privateNextAction ?? null,
                          },
                          ...(client.privateMeetingHistory ?? []),
                        ].slice(0, 12),
                      };
              await tx
                .update(plannerClientLinks)
                .set(values)
                .where(eq(plannerClientLinks.id, data.id));
              return true;
            },
          );
          if (updated === "stale")
            return json(
              {
                message:
                  "Os próximos passos mudaram. Reabra a ficha antes de salvar novamente.",
              },
              409,
            );
          return updated
            ? json({
                ok: true,
                ...(data.action === "save-next-actions" ? { revision } : {}),
              })
            : notFound();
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
    const allowed = await plannerRepository
      .canUseWorkspace(actor)
      .catch(() => null);
    if (allowed === null) return unavailable();
    if (!allowed) return noPlanner();
    if (!isJSON(request)) return unexpectedFormat();
    const parsed = z
      .object({ id: idSchema })
      .safeParse(await request.json().catch(() => null));
    if (!parsed.success) return invalid();
    try {
      return (await plannerRepository.revoke(actor, parsed.data.id, "planner"))
        .length
        ? json({ ok: true })
        : notFound();
    } catch {
      return unavailable();
    }
  },
);

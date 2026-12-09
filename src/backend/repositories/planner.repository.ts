import { and, desc, eq, gt, isNotNull, isNull, or, exists } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { createHash, randomBytes } from "node:crypto";
import { getDatabaseClient } from "@/infrastructure/database/client";
import {
  authUsers,
  plannerAccessGrants,
  plannerClientLinks as links,
  plannerContactPreferences as contacts,
  portfolioObjectives,
  portfolioObjectiveBalanceReferences as balances,
  portfolioObjectiveReferenceBatches as batches,
} from "@/infrastructure/database/schema";
import { ApplicationError } from "@/backend/errors/application-error";

export const canonicalPlannerEmail = (email: string) =>
  email.trim().toLowerCase();
const hashInvite = (code: string) =>
  createHash("sha256").update(code).digest("hex");

const plannerUsers = alias(authUsers, "planner_users");

function eligiblePlanner(
  account: typeof authUsers | typeof plannerUsers,
  db: Pick<ReturnType<typeof getDatabaseClient>, "select">,
) {
  return and(
    eq(account.accountStatus, "ACTIVE"),
    or(
      eq(account.role, "ADMIN"),
      exists(
        db
          .select({ id: plannerAccessGrants.userId })
          .from(plannerAccessGrants)
          .where(eq(plannerAccessGrants.userId, account.id))
          .for("share"),
      ),
    ),
  );
}

export const plannerRepository = {
  async canUseWorkspace(actor: string) {
    const db = getDatabaseClient();
    const [account] = await db
      .select({ userId: authUsers.id })
      .from(authUsers)
      .where(and(eq(authUsers.id, actor), eligiblePlanner(authUsers, db)));
    return Boolean(account);
  },

  async invite(actor: string, intendedEmail: string, ownEmail: string) {
    const email = canonicalPlannerEmail(intendedEmail);
    if (email === canonicalPlannerEmail(ownEmail))
      throw new ApplicationError("Use o e-mail do cliente.", 400);
    const code = randomBytes(24).toString("base64url");
    const expiresAt = new Date(Date.now() + 7 * 86400_000);
    await getDatabaseClient()
      .insert(links)
      .values({
        plannerId: actor,
        inviteEmail: email,
        inviteHash: hashInvite(code),
        expiresAt,
      });
    return { code, expiresAt };
  },

  async previewInvite(email: string, code: string) {
    const db = getDatabaseClient();
    const [invitation] = await db
      .select({ plannerName: authUsers.name, plannerEmail: authUsers.email })
      .from(links)
      .innerJoin(authUsers, eq(authUsers.id, links.plannerId))
      .where(
        and(
          eq(links.inviteHash, hashInvite(code)),
          eq(links.inviteEmail, canonicalPlannerEmail(email)),
          isNull(links.acceptedAt),
          isNull(links.revokedAt),
          gt(links.expiresAt, new Date()),
          eligiblePlanner(authUsers, db),
        ),
      );
    return invitation;
  },

  async accept(actor: string, email: string, code: string) {
    const db = getDatabaseClient();
    try {
      return await db
        .update(links)
        .set({
          clientId: actor,
          acceptedAt: new Date(),
          inviteHash: null,
        })
        .where(
          and(
            eq(links.inviteHash, hashInvite(code)),
            exists(
              db
                .select({ id: authUsers.id })
                .from(authUsers)
                .where(
                  and(
                    eq(authUsers.id, links.plannerId),
                    eligiblePlanner(authUsers, db),
                  ),
                )
                .for("share"),
            ),

            eq(links.inviteEmail, canonicalPlannerEmail(email)),
            isNull(links.acceptedAt),
            isNull(links.revokedAt),
            gt(links.expiresAt, new Date()),
          ),
        )
        .returning({ id: links.id });
    } catch (error) {
      if ((error as { cause?: { code?: string } }).cause?.code === "23505")
        return [];
      throw error;
    }
  },

  async revoke(actor: string, id: string, scope: "planner" | "client") {
    return getDatabaseClient()
      .update(links)
      .set({
        revokedAt: new Date(),
        inviteHash: null,
        lastReview: null,
        meetingDate: null,
      })
      .where(
        and(
          eq(links.id, id),
          eq(scope === "planner" ? links.plannerId : links.clientId, actor),
          isNull(links.revokedAt),
        ),
      )
      .returning({ id: links.id });
  },

  async listWorkspace(actor: string) {
    const db = getDatabaseClient();
    const own = await db
      .select({
        id: links.id,
        email: links.inviteEmail,
        acceptedAt: links.acceptedAt,
        expiresAt: links.expiresAt,
        meetingDate: links.meetingDate,
      })
      .from(links)
      .where(
        and(
          eq(links.plannerId, actor),
          isNull(links.revokedAt),
          or(isNotNull(links.acceptedAt), gt(links.expiresAt, new Date())),
        ),
      )
      .orderBy(links.createdAt);
    return { own };
  },

  async listConsent(actor: string) {
    const db = getDatabaseClient();
    const sharedWith = await db
      .select({
        id: links.id,
        name: authUsers.name,
        acceptedAt: links.acceptedAt,
      })
      .from(links)
      .innerJoin(authUsers, eq(authUsers.id, links.plannerId))
      .where(
        and(
          eq(links.clientId, actor),
          isNotNull(links.acceptedAt),
          isNull(links.revokedAt),
        ),
      );
    const [contact] = await db
      .select({ email: contacts.email, whatsapp: contacts.whatsapp })
      .from(contacts)
      .where(eq(contacts.userId, actor));
    return {
      sharedWith,
      contact: contact ?? { email: null, whatsapp: null },
    };
  },

  async setContact(
    actor: string,
    input: { email: string | null; whatsapp: string | null },
  ) {
    await getDatabaseClient()
      .insert(contacts)
      .values({ userId: actor, ...input })
      .onConflictDoUpdate({ target: contacts.userId, set: input });
  },

  async withAuthorizedClient<T>(
    actor: string,
    id: string,
    operation: (
      input: {
        clientId: string;
        name: string;
        email: string | null;
        whatsapp: string | null;
        lastReview: typeof links.$inferSelect.lastReview;
        meetingDate: string | null;
      },
      tx: Parameters<
        Parameters<ReturnType<typeof getDatabaseClient>["transaction"]>[0]
      >[0],
    ) => Promise<T>,
  ): Promise<T | null> {
    return getDatabaseClient().transaction(async (tx) => {
      const [link] = await tx
        .select({
          clientId: links.clientId,
          lastReview: links.lastReview,
          meetingDate: links.meetingDate,
          name: authUsers.name,
        })
        .from(links)
        .innerJoin(authUsers, eq(authUsers.id, links.clientId))
        .innerJoin(plannerUsers, eq(plannerUsers.id, links.plannerId))
        .where(
          and(
            eq(links.id, id),
            eq(links.plannerId, actor),
            eligiblePlanner(plannerUsers, tx),
            isNotNull(links.acceptedAt),
            isNull(links.revokedAt),
            eq(authUsers.accountStatus, "ACTIVE"),
          ),
        )
        .for("update", { of: [links, plannerUsers] });
      if (!link?.clientId) return null;
      const [contact] = await tx
        .select({ email: contacts.email, whatsapp: contacts.whatsapp })
        .from(contacts)
        .where(eq(contacts.userId, link.clientId));
      return operation(
        {
          ...link,
          clientId: link.clientId,
          email: contact?.email ?? null,
          whatsapp: contact?.whatsapp ?? null,
        },
        tx,
      );
    });
  },

  async listGoals(
    clientId: string,
    reader: Pick<
      ReturnType<typeof getDatabaseClient>,
      "select" | "selectDistinctOn"
    >,
  ) {
    const goals = await reader
      .select({
        id: portfolioObjectives.id,
        name: portfolioObjectives.name,
        targetAmount: portfolioObjectives.targetAmount,
        monthlyPlannedAmount: portfolioObjectives.monthlyPlannedAmount,
      })
      .from(portfolioObjectives)
      .where(eq(portfolioObjectives.userId, clientId))
      .orderBy(portfolioObjectives.createdAt);
    const refs = await reader
      .selectDistinctOn([balances.objectiveId], {
        objectiveId: balances.objectiveId,
        progressCents: balances.amountCents,
        observedOn: batches.observedOn,
      })
      .from(balances)
      .innerJoin(
        batches,
        and(eq(batches.id, balances.batchId), eq(batches.userId, clientId)),
      )
      .where(eq(balances.userId, clientId))
      .orderBy(
        balances.objectiveId,
        desc(batches.observedOn),
        desc(balances.createdAt),
      );
    const map = new Map(refs.map((ref) => [ref.objectiveId, ref]));
    return goals.map(({ id, ...goal }) => ({
      id,
      ...goal,
      progressCents: map.get(id)?.progressCents ?? null,
      observedOn: map.get(id)?.observedOn ?? null,
    }));
  },
};

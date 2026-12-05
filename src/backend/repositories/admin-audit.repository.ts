import { and, desc, eq, gte, lt } from "drizzle-orm";
import {
  adminAuditPageSize,
  adminAuditRetentionStart,
  type AdminAuditAction,
  type AdminAuditResult,
  type AdminSupportReason,
} from "@/backend/security/admin-audit";
import { getDatabaseClient } from "@/infrastructure/database/client";
import { adminAuditEvents, authUsers } from "@/infrastructure/database/schema";

export type AdminAuditEvent = {
  actorId: string;
  targetId: string | null;
  action: AdminAuditAction;
  result: AdminAuditResult;
  supportReason?: AdminSupportReason;
};

export type AdminAuditFilters = {
  from?: Date;
  until?: Date;
  actorId?: string;
  action?: AdminAuditAction;
};

export class AdminAuditRepository {
  async append(
    event: AdminAuditEvent,
    writer: Pick<
      ReturnType<typeof getDatabaseClient>,
      "insert"
    > = getDatabaseClient(),
  ) {
    await this.appendMany([event], writer);
  }

  async appendMany(
    events: readonly AdminAuditEvent[],
    writer: Pick<
      ReturnType<typeof getDatabaseClient>,
      "insert"
    > = getDatabaseClient(),
  ) {
    await writer.insert(adminAuditEvents).values(
      events.map((event) => ({
        actorId: event.actorId,
        targetId: event.targetId,
        action: event.action,
        result: event.result,
        supportReason: event.supportReason,
      })),
    );
  }

  async list(filter: AdminAuditFilters, now = new Date()) {
    const retentionStart = adminAuditRetentionStart(now);
    const start =
      filter.from && filter.from > retentionStart
        ? filter.from
        : retentionStart;
    const rows = await getDatabaseClient()
      .select({
        id: adminAuditEvents.id,
        occurredAt: adminAuditEvents.occurredAt,
        actorId: adminAuditEvents.actorId,
        actorName: authUsers.name,
        targetId: adminAuditEvents.targetId,
        action: adminAuditEvents.action,
        result: adminAuditEvents.result,
        supportReason: adminAuditEvents.supportReason,
      })
      .from(adminAuditEvents)
      .leftJoin(authUsers, eq(authUsers.id, adminAuditEvents.actorId))
      .where(
        and(
          gte(adminAuditEvents.occurredAt, start),
          filter.until
            ? lt(adminAuditEvents.occurredAt, filter.until)
            : undefined,
          filter.actorId
            ? eq(adminAuditEvents.actorId, filter.actorId)
            : undefined,
          filter.action
            ? eq(adminAuditEvents.action, filter.action)
            : undefined,
        ),
      )
      .orderBy(desc(adminAuditEvents.occurredAt), desc(adminAuditEvents.id))
      .limit(adminAuditPageSize + 1);
    return {
      events: rows.slice(0, adminAuditPageSize),
      hasMore: rows.length > adminAuditPageSize,
    };
  }

  async purgeExpired(now = new Date()) {
    await getDatabaseClient()
      .delete(adminAuditEvents)
      .where(lt(adminAuditEvents.occurredAt, adminAuditRetentionStart(now)));
  }
}

export const adminAuditRepository = new AdminAuditRepository();

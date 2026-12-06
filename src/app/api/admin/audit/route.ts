import { z } from "zod";
import { ApplicationError } from "@/backend/errors/application-error";
import { adminAuditRepository } from "@/backend/repositories/admin-audit.repository";
import {
  adminAuditActions,
  adminAuditRetentionDays,
} from "@/backend/security/admin-audit";
import { requireRole } from "@/infrastructure/auth/authorization";
import {
  getApiRequestId,
  withApiRequestLogging,
} from "@/infrastructure/logging/api-request";
import { logger } from "@/infrastructure/logging/logger";

const day = z.iso.date();
const cursor = z
  .string()
  .regex(/^[A-Za-z0-9_-]{48}$/)
  .transform((value) => Buffer.from(value, "base64url").toString("utf8"))
  .pipe(z.uuid());

const filters = z
  .object({
    from: day.optional(),
    through: day.optional(),
    actorId: z.string().trim().min(1).max(128).optional(),
    action: z.enum(adminAuditActions).optional(),
    olderThanId: cursor.optional(),
  })
  .refine(
    (value) => !value.from || !value.through || value.through >= value.from,
  );
const oneDay = 86_400_000;

function json(body: Record<string, unknown>, requestId: string, status = 200) {
  return Response.json(
    { ...body, requestId },
    {
      status,
      headers: {
        "Cache-Control": "private, no-store",
        "x-request-id": requestId,
      },
    },
  );
}

export const GET = withApiRequestLogging(
  "GET",
  "/api/admin/audit",
  async function GET(request: Request) {
    const requestId = getApiRequestId(request);
    try {
      await requireRole("ADMIN", request.headers);
      const p = new URL(request.url).searchParams;
      const query = filters.safeParse({
        from: p.get("from") ?? undefined,
        through: p.get("through") ?? undefined,
        actorId: p.get("actor") ?? undefined,
        action: p.get("action") ?? undefined,
        olderThanId: p.get("cursor") ?? undefined,
      });
      if (!query.success) {
        return json(
          { message: "Confira as datas e os filtros da auditoria." },
          requestId,
          400,
        );
      }
      const { from, through, actorId, action, olderThanId } = query.data;
      const audit = await adminAuditRepository.list({
        from: from ? new Date(`${from}T00:00:00-03:00`) : undefined,
        until: through
          ? new Date(Date.parse(`${through}T00:00:00-03:00`) + oneDay)
          : undefined,
        actorId,
        action,
        olderThanId,
      });
      return json(
        { ...audit, retentionDays: adminAuditRetentionDays },
        requestId,
      );
    } catch (error) {
      if (error instanceof ApplicationError) {
        return json({ message: error.message }, requestId, error.statusCode);
      }
      logger.error("admin_audit_read_failed", {
        requestId,
        errorType: error instanceof Error ? error.name : typeof error,
      });
      return json(
        { message: "Não foi possível abrir a auditoria." },
        requestId,
        503,
      );
    }
  },
);

CREATE TABLE "admin_audit_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"occurredAt" timestamp with time zone DEFAULT now() NOT NULL,
	"actorId" varchar(128) NOT NULL,
	"targetId" varchar(128),
	"action" varchar(24) NOT NULL,
	"result" varchar(10) NOT NULL,
	"supportReason" varchar(24),
	CONSTRAINT "admin_audit_events_action_check" CHECK ("admin_audit_events"."action" IN ('SUPPORT_STARTED', 'SUPPORT_ENDED', 'ACCOUNT_UPDATED', 'ACCOUNT_REMOVED')),
	CONSTRAINT "admin_audit_events_result_check" CHECK ("admin_audit_events"."result" IN ('APPLIED', 'DENIED')),
	CONSTRAINT "admin_audit_events_reason_check" CHECK (("admin_audit_events"."supportReason" IS NULL OR
        ("admin_audit_events"."action" = 'SUPPORT_STARTED' AND "admin_audit_events"."supportReason" IN ('HELP_REQUEST', 'INVESTIGATE_ISSUE', 'CHECK_ACCESS')))
        AND ("admin_audit_events"."action" <> 'SUPPORT_STARTED' OR "admin_audit_events"."result" <> 'APPLIED' OR "admin_audit_events"."supportReason" IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX "admin_audit_events_occurred_idx" ON "admin_audit_events" USING btree ("occurredAt" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "admin_audit_events_actor_idx" ON "admin_audit_events" USING btree ("actorId","occurredAt" DESC NULLS LAST);
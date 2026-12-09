CREATE TABLE "planner_client_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plannerId" text NOT NULL,
	"clientId" text,
	"inviteEmail" text NOT NULL,
	"inviteHash" text,
	"expiresAt" timestamp with time zone NOT NULL,
	"acceptedAt" timestamp with time zone,
	"revokedAt" timestamp with time zone,
	"lastReview" jsonb,
	"meetingDate" date,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "planner_client_links_not_self" CHECK ("planner_client_links"."plannerId" <> "planner_client_links"."clientId"),
	CONSTRAINT "planner_client_links_consent_check" CHECK (("planner_client_links"."acceptedAt" is null and "planner_client_links"."clientId" is null) or ("planner_client_links"."acceptedAt" is not null and "planner_client_links"."clientId" is not null and "planner_client_links"."inviteHash" is null))
);
--> statement-breakpoint
CREATE TABLE "planner_contact_preferences" (
	"userId" text PRIMARY KEY NOT NULL,
	"email" text,
	"whatsapp" varchar(15)
);
--> statement-breakpoint
ALTER TABLE "planner_client_links" ADD CONSTRAINT "planner_client_links_plannerId_auth_users_id_fk" FOREIGN KEY ("plannerId") REFERENCES "public"."auth_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planner_client_links" ADD CONSTRAINT "planner_client_links_clientId_auth_users_id_fk" FOREIGN KEY ("clientId") REFERENCES "public"."auth_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planner_contact_preferences" ADD CONSTRAINT "planner_contact_preferences_userId_auth_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."auth_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "planner_client_links_invite_hash_uidx" ON "planner_client_links" USING btree ("inviteHash");--> statement-breakpoint
CREATE UNIQUE INDEX "planner_client_links_active_pair_uidx" ON "planner_client_links" USING btree ("plannerId","clientId") WHERE "planner_client_links"."revokedAt" is null and "planner_client_links"."acceptedAt" is not null;--> statement-breakpoint
CREATE INDEX "planner_client_links_planner_idx" ON "planner_client_links" USING btree ("plannerId");--> statement-breakpoint
CREATE INDEX "planner_client_links_client_idx" ON "planner_client_links" USING btree ("clientId");
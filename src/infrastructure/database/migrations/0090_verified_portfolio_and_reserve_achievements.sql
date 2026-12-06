CREATE TABLE "portfolio_wealth_confirmations" (
	"userId" text NOT NULL,
	"period" varchar(7) NOT NULL,
	"observationRevision" varchar(64) NOT NULL,
	"confirmedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wealth_confirmation_owner_period_pk" PRIMARY KEY("userId","period"),
	CONSTRAINT "wealth_confirmation_period_chk" CHECK ("portfolio_wealth_confirmations"."period" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
);
--> statement-breakpoint
CREATE TABLE "reserve_achievement_verification_anchors" (
	"userId" text PRIMARY KEY NOT NULL,
	"lastBalanceReferenceId" uuid,
	"proofDigest" varchar(64) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "portfolio_wealth_confirmations" ADD CONSTRAINT "portfolio_wealth_confirmations_userId_auth_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."auth_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reserve_achievement_verification_anchors" ADD CONSTRAINT "reserve_achievement_verification_anchors_userId_auth_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."auth_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reserve_achievement_verification_anchors" ADD CONSTRAINT "reserve_achievement_verification_anchors_lastBalanceReferenceId_portfolio_objective_balance_references_id_fk" FOREIGN KEY ("lastBalanceReferenceId") REFERENCES "public"."portfolio_objective_balance_references"("id") ON DELETE set null ON UPDATE no action;
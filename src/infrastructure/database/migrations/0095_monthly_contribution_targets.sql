CREATE TABLE "monthly_contribution_targets" (
	"userId" text NOT NULL,
	"month" varchar(7) NOT NULL,
	"amountCents" bigint NOT NULL,
	CONSTRAINT "monthly_contribution_targets_userId_month_pk" PRIMARY KEY("userId","month"),
	CONSTRAINT "monthly_contribution_targets_valid_month" CHECK ("monthly_contribution_targets"."month" ~ '^(19[0-9]{2}|20[0-9]{2})-(0[1-9]|1[0-2])$'),
	CONSTRAINT "monthly_contribution_targets_valid_cents" CHECK ("monthly_contribution_targets"."amountCents" between 0 and 999999999999)
);
--> statement-breakpoint
ALTER TABLE "monthly_contribution_targets" ADD CONSTRAINT "monthly_contribution_targets_userId_auth_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."auth_users"("id") ON DELETE cascade ON UPDATE no action;
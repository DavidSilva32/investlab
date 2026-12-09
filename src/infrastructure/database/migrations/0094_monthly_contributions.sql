CREATE TABLE "monthly_contributions" (
	"userId" text NOT NULL,
	"month" varchar(7) NOT NULL,
	"amountCents" bigint NOT NULL,
	"source" text DEFAULT 'client_reported' NOT NULL,
	"confirmedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "monthly_contributions_userId_month_pk" PRIMARY KEY("userId","month"),
	CONSTRAINT "monthly_contributions_valid_month" CHECK ("monthly_contributions"."month" ~ '^(19[0-9]{2}|20[0-9]{2})-(0[1-9]|1[0-2])$'),
	CONSTRAINT "monthly_contributions_valid_cents" CHECK ("monthly_contributions"."amountCents" between 0 and 999999999999),
	CONSTRAINT "monthly_contributions_client_reported" CHECK ("monthly_contributions"."source" = 'client_reported')
);
--> statement-breakpoint
ALTER TABLE "monthly_contributions" ADD CONSTRAINT "monthly_contributions_userId_auth_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."auth_users"("id") ON DELETE cascade ON UPDATE no action;
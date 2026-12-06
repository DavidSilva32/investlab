CREATE TABLE "financial_paid_essential_reviews" (
	"userId" text NOT NULL,
	"month" varchar(7) NOT NULL,
	"evidenceRevision" varchar(64) NOT NULL,
	"choices" jsonb NOT NULL,
	"confirmedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "financial_paid_essential_review_owner_month_pk" PRIMARY KEY("userId","month"),
	CONSTRAINT "financial_paid_essential_review_month_chk" CHECK ("financial_paid_essential_reviews"."month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "financial_paid_essential_review_revision_chk" CHECK ("financial_paid_essential_reviews"."evidenceRevision" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "financial_paid_essential_review_choices_chk" CHECK (jsonb_typeof("financial_paid_essential_reviews"."choices") = 'array')
);
--> statement-breakpoint
ALTER TABLE "financial_paid_essential_reviews" ADD CONSTRAINT "financial_paid_essential_reviews_userId_auth_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."auth_users"("id") ON DELETE cascade ON UPDATE no action;
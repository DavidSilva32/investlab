CREATE TABLE "financial_month_review_confirmations" (
	"userId" text NOT NULL,
	"month" varchar(7) NOT NULL,
	"statementImportId" uuid,
	"accountAlias" varchar(80) NOT NULL,
	"confirmedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "financial_month_review_confirmations_userId_month_pk" PRIMARY KEY("userId","month"),
	CONSTRAINT "financial_month_review_confirmation_month_chk" CHECK ("financial_month_review_confirmations"."month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
);
--> statement-breakpoint
ALTER TABLE "financial_month_review_confirmations" ADD CONSTRAINT "financial_month_review_confirmations_userId_auth_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."auth_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_month_review_confirmations" ADD CONSTRAINT "financial_month_review_confirmations_statementImportId_financial_statement_imports_id_fk" FOREIGN KEY ("statementImportId") REFERENCES "public"."financial_statement_imports"("id") ON DELETE set null ON UPDATE no action;
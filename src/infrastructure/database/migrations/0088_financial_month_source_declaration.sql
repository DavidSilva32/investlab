CREATE TABLE "financial_month_scope_declarations" (
	"userId" text NOT NULL,
	"month" varchar(7) NOT NULL,
	"scopeRevision" varchar(64) NOT NULL,
	"outsideSources" varchar(24) NOT NULL,
	"declaredAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "financial_month_scope_owner_month_pk" PRIMARY KEY("userId","month"),
	CONSTRAINT "financial_month_scope_month_chk" CHECK ("financial_month_scope_declarations"."month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "financial_month_scope_outside_chk" CHECK ("financial_month_scope_declarations"."outsideSources" in ('reported', 'none-known'))
);
--> statement-breakpoint
ALTER TABLE "financial_month_scope_declarations" ADD CONSTRAINT "financial_month_scope_declarations_userId_auth_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."auth_users"("id") ON DELETE cascade ON UPDATE no action;
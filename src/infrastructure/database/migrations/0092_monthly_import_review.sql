CREATE TABLE "monthly_import_changes" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"month" varchar(7) NOT NULL,
	"source" varchar(4) NOT NULL,
	"importId" uuid NOT NULL,
	"changeKey" varchar(80) NOT NULL,
	"resultLabel" text,
	"observedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "monthly_import_review_markers" (
	"userId" text NOT NULL,
	"month" varchar(7) NOT NULL,
	"bankCursor" bigint NOT NULL,
	"b3Cursor" bigint NOT NULL,
	"reviewedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "monthly_import_review_markers_userId_month_pk" PRIMARY KEY("userId","month")
);
--> statement-breakpoint
ALTER TABLE "monthly_import_changes" ADD CONSTRAINT "monthly_import_changes_userId_auth_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."auth_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_import_review_markers" ADD CONSTRAINT "monthly_import_review_markers_userId_auth_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."auth_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "monthly_import_changes_idempotency" ON "monthly_import_changes" USING btree ("userId","month","source","importId","changeKey");--> statement-breakpoint
CREATE INDEX "monthly_import_changes_owner_month_idx" ON "monthly_import_changes" USING btree ("userId","month","id");
CREATE TABLE "planner_access_grants" (
	"userId" text PRIMARY KEY NOT NULL,
	"grantedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "planner_access_grants" ADD CONSTRAINT "planner_access_grants_userId_auth_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."auth_users"("id") ON DELETE cascade ON UPDATE no action;
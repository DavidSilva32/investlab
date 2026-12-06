CREATE TABLE "account_achievements" (
	"userId" text NOT NULL,
	"code" varchar(64) NOT NULL,
	"recognition" varchar(16) NOT NULL,
	"earnedAt" timestamp with time zone DEFAULT now() NOT NULL,
	"deliveryKey" uuid,
	"frameEnabled" boolean DEFAULT false NOT NULL,
	CONSTRAINT "account_achievements_userId_code_pk" PRIMARY KEY("userId","code"),
	CONSTRAINT "account_achievements_recognition_chk" CHECK ("account_achievements"."recognition" in ('crossing', 'first-verified'))
);
--> statement-breakpoint
ALTER TABLE "account_achievements" ADD CONSTRAINT "account_achievements_userId_auth_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."auth_users"("id") ON DELETE cascade ON UPDATE no action;
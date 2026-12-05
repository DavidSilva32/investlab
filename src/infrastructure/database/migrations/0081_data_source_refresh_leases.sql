CREATE TABLE "data_source_refresh_leases" (
	"source" varchar(32) PRIMARY KEY NOT NULL,
	"status" varchar(12) NOT NULL,
	"leaseToken" uuid NOT NULL,
	"leaseExpiresAt" timestamp with time zone NOT NULL,
	"startedAt" timestamp with time zone NOT NULL,
	"finishedAt" timestamp with time zone,
	"lastSucceededAt" timestamp with time zone,
	"retryAfter" timestamp with time zone,
	CONSTRAINT "data_source_refresh_lease_status_check" CHECK ("data_source_refresh_leases"."status" IN ('RUNNING', 'COMPLETED', 'FAILED'))
);

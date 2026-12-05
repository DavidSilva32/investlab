CREATE TABLE "financial_category_budgets" (
	"userId" text NOT NULL,
	"monthStart" date NOT NULL,
	"categoryId" uuid NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	CONSTRAINT "financial_category_budgets_userId_monthStart_categoryId_pk" PRIMARY KEY("userId","monthStart","categoryId"),
	CONSTRAINT "financial_category_budgets_amount_check" CHECK ("financial_category_budgets"."amount" > 0),
	CONSTRAINT "financial_category_budgets_month_check" CHECK (extract(day from "financial_category_budgets"."monthStart") = 1)
);
--> statement-breakpoint
ALTER TABLE "financial_category_budgets" ADD CONSTRAINT "financial_category_budgets_userId_auth_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."auth_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_category_budgets" ADD CONSTRAINT "financial_category_budgets_categoryId_financial_categories_id_fk" FOREIGN KEY ("categoryId") REFERENCES "public"."financial_categories"("id") ON DELETE cascade ON UPDATE no action;
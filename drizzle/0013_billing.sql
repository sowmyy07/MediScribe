CREATE TYPE "public"."billing_plan" AS ENUM('voice', 'token');--> statement-breakpoint
CREATE TYPE "public"."budget_action" AS ENUM('keep', 'pause_ai', 'pause_all');--> statement-breakpoint
CREATE TYPE "public"."usage_service" AS ENUM('voice', 'ai');--> statement-breakpoint
CREATE TABLE "billing_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"usd_inr" numeric(8, 2) DEFAULT '88' NOT NULL,
	"markup_pct" numeric(5, 2) DEFAULT '10' NOT NULL,
	"voice_per_min_usd" numeric(10, 6) DEFAULT '0.0098' NOT NULL,
	"ai_in_per_m_usd" numeric(10, 4) DEFAULT '4' NOT NULL,
	"ai_cache_read_per_m_usd" numeric(10, 4) DEFAULT '0.2' NOT NULL,
	"ai_cache_write_per_m_usd" numeric(10, 4) DEFAULT '5' NOT NULL,
	"ai_out_per_m_usd" numeric(10, 4) DEFAULT '20' NOT NULL,
	"seller_name" text,
	"seller_address" text,
	"seller_phone" text,
	"seller_email" text,
	"seller_gstin" text,
	"seller_upi" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"month" date NOT NULL,
	"number" text NOT NULL,
	"voice_minutes" numeric(10, 2) NOT NULL,
	"voice_inr" numeric(12, 2) NOT NULL,
	"ai_reads" integer NOT NULL,
	"ai_inr" numeric(12, 2) NOT NULL,
	"doctors" integer NOT NULL,
	"fee_per_doctor_inr" integer NOT NULL,
	"total_inr" numeric(12, 2) NOT NULL,
	"issued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paid_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "platform_costs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"monthly_inr" numeric(10, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "provider_checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"month" date NOT NULL,
	"provider" text NOT NULL,
	"console_usd" numeric(10, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "usage_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"service" "usage_service" NOT NULL,
	"seconds" numeric(10, 2) DEFAULT '0' NOT NULL,
	"tokens_in" integer DEFAULT 0 NOT NULL,
	"tokens_cache_read" integer DEFAULT 0 NOT NULL,
	"tokens_cache_write" integer DEFAULT 0 NOT NULL,
	"tokens_out" integer DEFAULT 0 NOT NULL,
	"model" text,
	"cost_inr" numeric(12, 4) NOT NULL,
	"charge_inr" numeric(12, 4) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "clinics" ADD COLUMN "plan" "billing_plan" DEFAULT 'voice' NOT NULL;--> statement-breakpoint
ALTER TABLE "clinics" ADD COLUMN "service_fee_inr" integer DEFAULT 2000 NOT NULL;--> statement-breakpoint
ALTER TABLE "clinics" ADD COLUMN "budget_inr" integer;--> statement-breakpoint
ALTER TABLE "clinics" ADD COLUMN "budget_alert_pct" integer DEFAULT 80 NOT NULL;--> statement-breakpoint
ALTER TABLE "clinics" ADD COLUMN "budget_action" "budget_action" DEFAULT 'keep' NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."clinics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usage_events" ADD CONSTRAINT "usage_events_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."clinics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "invoices_clinic_month_uq" ON "invoices" USING btree ("clinic_id","month");--> statement-breakpoint
CREATE UNIQUE INDEX "invoices_number_uq" ON "invoices" USING btree ("number");--> statement-breakpoint
CREATE UNIQUE INDEX "provider_checks_month_provider_uq" ON "provider_checks" USING btree ("month","provider");--> statement-breakpoint
CREATE INDEX "usage_events_clinic_time_idx" ON "usage_events" USING btree ("clinic_id","created_at");--> statement-breakpoint
-- The single settings row the app reads (id 1).
INSERT INTO "billing_settings" ("id") VALUES (1) ON CONFLICT DO NOTHING;

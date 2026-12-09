CREATE TYPE "public"."speech_fix_status" AS ENUM('suggested', 'active', 'ignored');--> statement-breakpoint
CREATE TABLE "heard_misses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"kind" "alias_kind" NOT NULL,
	"heard_key" text NOT NULL,
	"heard" text NOT NULL,
	"seen" integer DEFAULT 1 NOT NULL,
	"ignored" boolean DEFAULT false NOT NULL,
	"last_seen" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "speech_fixes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"heard" text NOT NULL,
	"means" text NOT NULL,
	"status" "speech_fix_status" DEFAULT 'suggested' NOT NULL,
	"seen" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "heard_misses" ADD CONSTRAINT "heard_misses_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."clinics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "speech_fixes" ADD CONSTRAINT "speech_fixes_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."clinics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "heard_misses_clinic_kind_key_uq" ON "heard_misses" USING btree ("clinic_id","kind","heard_key");--> statement-breakpoint
CREATE UNIQUE INDEX "speech_fixes_clinic_heard_uq" ON "speech_fixes" USING btree ("clinic_id","heard");
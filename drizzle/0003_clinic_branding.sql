CREATE TYPE "public"."letterpad_mode" AS ENUM('preprinted', 'plain');--> statement-breakpoint
ALTER TABLE "clinics" ADD COLUMN "tagline" text;--> statement-breakpoint
ALTER TABLE "clinics" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "clinics" ADD COLUMN "logo_data_url" text;--> statement-breakpoint
ALTER TABLE "clinics" ADD COLUMN "brand_color" text DEFAULT '#0f766e' NOT NULL;--> statement-breakpoint
ALTER TABLE "clinics" ADD COLUMN "timezone" text DEFAULT 'Asia/Kolkata' NOT NULL;--> statement-breakpoint
ALTER TABLE "clinics" ADD COLUMN "letterpad_mode" "letterpad_mode" DEFAULT 'preprinted' NOT NULL;--> statement-breakpoint
ALTER TABLE "clinics" ADD COLUMN "rx_footer" text;
ALTER TYPE "public"."prescription_status" ADD VALUE 'example';--> statement-breakpoint
ALTER TABLE "prescriptions" ALTER COLUMN "patient_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "prescriptions" ADD COLUMN "review_after_days" integer;
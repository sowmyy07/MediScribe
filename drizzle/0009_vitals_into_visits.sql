DROP INDEX "vitals_clinic_day_token_uq";--> statement-breakpoint
ALTER TABLE "vitals" ALTER COLUMN "visit_id" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "vitals_visit_uq" ON "vitals" USING btree ("visit_id");--> statement-breakpoint
ALTER TABLE "vitals" DROP COLUMN "visit_date";--> statement-breakpoint
ALTER TABLE "vitals" DROP COLUMN "token_no";
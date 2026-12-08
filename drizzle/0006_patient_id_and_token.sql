ALTER TABLE "clinics" ADD COLUMN "patient_id_prefix" text;--> statement-breakpoint
-- Existing patients get numbers in the order they were added, per hospital.
ALTER TABLE "patients" ADD COLUMN "patient_no" integer;--> statement-breakpoint
UPDATE "patients" p SET "patient_no" = n.rn FROM (
  SELECT id, row_number() OVER (PARTITION BY clinic_id ORDER BY created_at, id) AS rn FROM "patients"
) n WHERE n.id = p.id;--> statement-breakpoint
ALTER TABLE "patients" ALTER COLUMN "patient_no" SET NOT NULL;--> statement-breakpoint
-- Existing vitals: the day in the hospital's time zone, and tokens in arrival order for that day.
ALTER TABLE "vitals" ADD COLUMN "visit_date" date;--> statement-breakpoint
ALTER TABLE "vitals" ADD COLUMN "token_no" integer;--> statement-breakpoint
UPDATE "vitals" v SET "visit_date" = (v.created_at AT TIME ZONE c.timezone)::date FROM "clinics" c WHERE c.id = v.clinic_id;--> statement-breakpoint
UPDATE "vitals" v SET "token_no" = n.rn FROM (
  SELECT id, row_number() OVER (PARTITION BY clinic_id, visit_date ORDER BY created_at, id) AS rn FROM "vitals"
) n WHERE n.id = v.id;--> statement-breakpoint
ALTER TABLE "vitals" ALTER COLUMN "visit_date" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "vitals" ALTER COLUMN "token_no" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "patients_clinic_no_uq" ON "patients" USING btree ("clinic_id","patient_no");--> statement-breakpoint
CREATE UNIQUE INDEX "vitals_clinic_day_token_uq" ON "vitals" USING btree ("clinic_id","visit_date","token_no");

CREATE TYPE "public"."visit_status" AS ENUM('waiting', 'with_doctor', 'done', 'no_show');--> statement-breakpoint
CREATE TABLE "visits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"visit_date" date NOT NULL,
	"token_no" integer NOT NULL,
	"status" "visit_status" DEFAULT 'waiting' NOT NULL,
	"prescription_id" uuid,
	"arrived_at" timestamp with time zone DEFAULT now() NOT NULL,
	"called_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "vitals" ADD COLUMN "visit_id" uuid;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."clinics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_prescription_id_prescriptions_id_fk" FOREIGN KEY ("prescription_id") REFERENCES "public"."prescriptions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "visits_clinic_day_token_uq" ON "visits" USING btree ("clinic_id","visit_date","token_no");--> statement-breakpoint
CREATE INDEX "visits_clinic_day_status_idx" ON "visits" USING btree ("clinic_id","visit_date","status");--> statement-breakpoint
CREATE INDEX "visits_patient_idx" ON "visits" USING btree ("clinic_id","patient_id","visit_date");--> statement-breakpoint
ALTER TABLE "vitals" ADD CONSTRAINT "vitals_visit_id_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."visits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Existing vitals become visits (same id), keeping their day and token. Used by a prescription = done.
INSERT INTO "visits" (id, clinic_id, patient_id, visit_date, token_no, status, prescription_id, arrived_at, completed_at, created_at)
SELECT v.id, v.clinic_id, v.patient_id, v.visit_date, v.token_no,
       CASE WHEN v.prescription_id IS NULL THEN 'waiting'::visit_status ELSE 'done'::visit_status END,
       v.prescription_id, v.created_at, p.confirmed_at, v.created_at
FROM "vitals" v LEFT JOIN "prescriptions" p ON p.id = v.prescription_id;--> statement-breakpoint
UPDATE "vitals" SET "visit_id" = "id";--> statement-breakpoint
-- Confirmed prescriptions with no visit yet: a finished visit on that day, tokens after the existing ones.
INSERT INTO "visits" (clinic_id, patient_id, visit_date, token_no, status, prescription_id, arrived_at, completed_at, created_at)
SELECT r.clinic_id, r.patient_id, r.day,
       COALESCE((SELECT max(token_no) FROM "visits" x WHERE x.clinic_id = r.clinic_id AND x.visit_date = r.day), 0)
         + row_number() OVER (PARTITION BY r.clinic_id, r.day ORDER BY r.confirmed_at),
       'done', r.id, r.confirmed_at, r.confirmed_at, r.confirmed_at
FROM (
  SELECT p.id, p.clinic_id, p.patient_id, p.confirmed_at, (p.confirmed_at AT TIME ZONE c.timezone)::date AS day
  FROM "prescriptions" p JOIN "clinics" c ON c.id = p.clinic_id
  WHERE p.status = 'confirmed' AND p.patient_id IS NOT NULL AND p.confirmed_at IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM "visits" x WHERE x.prescription_id = p.id)
) r;--> statement-breakpoint
CREATE TRIGGER visits_live AFTER INSERT OR UPDATE OR DELETE ON "visits" FOR EACH ROW EXECUTE FUNCTION mediscribe_notify();

CREATE TABLE "vitals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"prescription_id" uuid,
	"recorded_by" text,
	"height_cm" numeric(5, 1),
	"weight_kg" numeric(5, 1),
	"temperature_f" numeric(4, 1),
	"pulse" integer,
	"bp_systolic" integer,
	"bp_diastolic" integer,
	"spo2" integer,
	"resp_rate" integer,
	"sugar_mg_dl" integer,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "vitals" ADD CONSTRAINT "vitals_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."clinics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vitals" ADD CONSTRAINT "vitals_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vitals" ADD CONSTRAINT "vitals_prescription_id_prescriptions_id_fk" FOREIGN KEY ("prescription_id") REFERENCES "public"."prescriptions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vitals_clinic_patient_idx" ON "vitals" USING btree ("clinic_id","patient_id","created_at");--> statement-breakpoint
CREATE INDEX "vitals_prescription_idx" ON "vitals" USING btree ("prescription_id");
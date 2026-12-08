-- The app is now Dhanvaani: live-update NOTIFYs go on channel "dhanvaani" (was "mediscribe").
CREATE OR REPLACE FUNCTION dhanvaani_notify() RETURNS trigger AS $$
DECLARE
  rec record := COALESCE(NEW, OLD);
  clinic uuid;
BEGIN
  IF TG_TABLE_NAME = 'clinics' THEN
    clinic := rec.id;
  ELSE
    clinic := rec.clinic_id;
  END IF;
  PERFORM pg_notify('dhanvaani', json_build_object('clinic', clinic, 'table', TG_TABLE_NAME, 'op', TG_OP)::text);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
DROP TRIGGER IF EXISTS clinics_live ON "clinics";--> statement-breakpoint
DROP TRIGGER IF EXISTS doctors_live ON "doctors";--> statement-breakpoint
DROP TRIGGER IF EXISTS patients_live ON "patients";--> statement-breakpoint
DROP TRIGGER IF EXISTS prescriptions_live ON "prescriptions";--> statement-breakpoint
DROP TRIGGER IF EXISTS vitals_live ON "vitals";--> statement-breakpoint
DROP TRIGGER IF EXISTS visits_live ON "visits";--> statement-breakpoint
CREATE TRIGGER clinics_live AFTER INSERT OR UPDATE OR DELETE ON "clinics" FOR EACH ROW EXECUTE FUNCTION dhanvaani_notify();--> statement-breakpoint
CREATE TRIGGER doctors_live AFTER INSERT OR UPDATE OR DELETE ON "doctors" FOR EACH ROW EXECUTE FUNCTION dhanvaani_notify();--> statement-breakpoint
CREATE TRIGGER patients_live AFTER INSERT OR UPDATE OR DELETE ON "patients" FOR EACH ROW EXECUTE FUNCTION dhanvaani_notify();--> statement-breakpoint
CREATE TRIGGER prescriptions_live AFTER INSERT OR UPDATE OR DELETE ON "prescriptions" FOR EACH ROW EXECUTE FUNCTION dhanvaani_notify();--> statement-breakpoint
CREATE TRIGGER vitals_live AFTER INSERT OR UPDATE OR DELETE ON "vitals" FOR EACH ROW EXECUTE FUNCTION dhanvaani_notify();--> statement-breakpoint
CREATE TRIGGER visits_live AFTER INSERT OR UPDATE OR DELETE ON "visits" FOR EACH ROW EXECUTE FUNCTION dhanvaani_notify();--> statement-breakpoint
DROP FUNCTION IF EXISTS mediscribe_notify();

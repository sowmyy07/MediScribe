-- Live updates: every change to these tables sends a NOTIFY on channel "mediscribe" with the
-- hospital and table, e.g. {"clinic":"…","table":"vitals","op":"INSERT"}. The app listens and pushes
-- it to every open screen of that hospital. Triggers fire for changes from any source, including
-- future sync jobs (WhatsApp appointments, pharmacy stock), and are delivered only on commit.
CREATE OR REPLACE FUNCTION mediscribe_notify() RETURNS trigger AS $$
DECLARE
  rec record := COALESCE(NEW, OLD);
  clinic uuid;
BEGIN
  IF TG_TABLE_NAME = 'clinics' THEN
    clinic := rec.id;
  ELSE
    clinic := rec.clinic_id;
  END IF;
  PERFORM pg_notify('mediscribe', json_build_object('clinic', clinic, 'table', TG_TABLE_NAME, 'op', TG_OP)::text);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER clinics_live AFTER INSERT OR UPDATE OR DELETE ON "clinics" FOR EACH ROW EXECUTE FUNCTION mediscribe_notify();--> statement-breakpoint
CREATE TRIGGER doctors_live AFTER INSERT OR UPDATE OR DELETE ON "doctors" FOR EACH ROW EXECUTE FUNCTION mediscribe_notify();--> statement-breakpoint
CREATE TRIGGER patients_live AFTER INSERT OR UPDATE OR DELETE ON "patients" FOR EACH ROW EXECUTE FUNCTION mediscribe_notify();--> statement-breakpoint
CREATE TRIGGER prescriptions_live AFTER INSERT OR UPDATE OR DELETE ON "prescriptions" FOR EACH ROW EXECUTE FUNCTION mediscribe_notify();--> statement-breakpoint
CREATE TRIGGER vitals_live AFTER INSERT OR UPDATE OR DELETE ON "vitals" FOR EACH ROW EXECUTE FUNCTION mediscribe_notify();

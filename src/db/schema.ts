// Database tables. Every clinic-owned table carries clinic_id so many clinics can share one database.
import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const sexEnum = pgEnum("sex", ["M", "F", "O"]);
export const foodEnum = pgEnum("food_timing", ["before_food", "after_food", "empty_stomach", "with_food"]);
export const prescriptionStatusEnum = pgEnum("prescription_status", ["draft", "confirmed", "example"]);
export const aliasKindEnum = pgEnum("alias_kind", ["drug", "test"]);
export const testCategoryEnum = pgEnum("test_category", ["blood", "urine", "scan", "xray", "other"]);

// How the prescription is printed: on the hospital's own pre-printed letterpad (we leave the header
// blank), or on plain paper with the header (logo, name, address, doctor) printed by us.
export const letterpadModeEnum = pgEnum("letterpad_mode", ["preprinted", "plain"]);

// One row per hospital / clinic (the tenant). Everything a hospital can make its own lives here;
// the engine (parser, matcher, screens) is the same for all.
export const clinics = pgTable("clinics", {
  id: id(),
  name: text("name").notNull(),
  tagline: text("tagline"), // "Multi-speciality clinic"
  address: text("address"),
  phone: text("phone"),
  email: text("email"),
  logoDataUrl: text("logo_data_url"), // small image as a data: URL (moves to S3 with deployment)
  brandColor: text("brand_color").notNull().default("#0f766e"), // #rrggbb, colours the app and the print
  timezone: text("timezone").notNull().default("Asia/Kolkata"),
  letterpadMode: letterpadModeEnum("letterpad_mode").notNull().default("preprinted"),
  // Blank space (mm) left at the top of the page so the print fits under the pre-printed letterpad header.
  letterpadTopMarginMm: integer("letterpad_top_margin_mm").notNull().default(60),
  // Blank space (mm) left at the bottom of the page for the pre-printed letterpad footer.
  letterpadBottomMarginMm: integer("letterpad_bottom_margin_mm").notNull().default(25),
  rxFooter: text("rx_footer"), // printed at the bottom, e.g. "Emergency: 98400 00000"
  patientIdPrefix: text("patient_id_prefix"), // "SC" -> SC-0042; empty = the hospital's initials
  createdAt: createdAt(),
});

export const doctors = pgTable("doctors", {
  id: id(),
  clinicId: uuid("clinic_id").notNull().references(() => clinics.id),
  name: text("name").notNull(),
  qualification: text("qualification"),
  registrationNo: text("registration_no"),
  createdAt: createdAt(),
});

export const patients = pgTable(
  "patients",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull().references(() => clinics.id),
    // Patient ID within the hospital: 1, 2, 3 ... shown as "SC-0001" (prefix from the hospital).
    patientNo: integer("patient_no").notNull(),
    name: text("name").notNull(),
    ageYears: integer("age_years"),
    sex: sexEnum("sex"),
    phone: text("phone"),
    // Made-up patient from `npm run demo` (removed by `npm run demo:clear`; real patients are never touched).
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("patients_clinic_no_uq").on(t.clinicId, t.patientNo),
    index("patients_clinic_phone_idx").on(t.clinicId, t.phone),
    index("patients_name_trgm_idx").using("gin", sql`${t.name} gin_trgm_ops`),
  ],
);

// Drug master. clinic_id NULL = shared catalogue; non-null = a clinic's own additions.
export const drugs = pgTable(
  "drugs",
  {
    id: id(),
    clinicId: uuid("clinic_id").references(() => clinics.id),
    brandName: text("brand_name").notNull(), // "Dolo 650", "A to Z NS"
    genericName: text("generic_name"), // "Paracetamol 650 mg"
    form: text("form"), // tab, cap, syrup, inj, oint, drops
    // Lowercase letters/digits only, used for fuzzy matching ("atozns", "dolo650").
    searchKey: text("search_key").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("drugs_search_trgm_idx").using("gin", sql`${t.searchKey} gin_trgm_ops`),
    index("drugs_clinic_idx").on(t.clinicId),
  ],
);

export const labTests = pgTable(
  "lab_tests",
  {
    id: id(),
    clinicId: uuid("clinic_id").references(() => clinics.id),
    code: text("code").notNull(), // "CBC", "USG Abdomen"
    fullName: text("full_name"), // "Complete Blood Count"
    category: testCategoryEnum("category").notNull().default("blood"),
    searchKey: text("search_key").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("lab_tests_search_trgm_idx").using("gin", sql`${t.searchKey} gin_trgm_ops`)],
);

// Learning from corrections: what speech-to-text heard -> what the doctor actually meant.
export const aliases = pgTable(
  "aliases",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull().references(() => clinics.id),
    kind: aliasKindEnum("kind").notNull(),
    heardKey: text("heard_key").notNull(), // normalised the same way as searchKey
    drugId: uuid("drug_id").references(() => drugs.id),
    testId: uuid("test_id").references(() => labTests.id),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("aliases_clinic_kind_heard_uq").on(t.clinicId, t.kind, t.heardKey)],
);

// Word fixes: "when speech-to-text hears X, the doctor means Y" (e.g. "bede" -> "BD", "dollar" -> "Dolo").
// Learned from the doctor's edits of the heard text: a suggestion first, active once kept (or seen 3 times).
// Active fixes are applied to every dictation before it is read.
export const speechFixStatusEnum = pgEnum("speech_fix_status", ["suggested", "active", "ignored"]);

export const speechFixes = pgTable(
  "speech_fixes",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull().references(() => clinics.id),
    heard: text("heard").notNull(), // lower case, single spaces
    means: text("means").notNull(),
    status: speechFixStatusEnum("status").notNull().default("suggested"),
    seen: integer("seen").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("speech_fixes_clinic_heard_uq").on(t.clinicId, t.heard)],
);

// Medicine or test names the reader could not match, so the doctor can teach them on the Training page.
// Teaching one (or correcting it in a prescription) turns it into an alias and removes it from here.
export const heardMisses = pgTable(
  "heard_misses",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull().references(() => clinics.id),
    kind: aliasKindEnum("kind").notNull(),
    heardKey: text("heard_key").notNull(), // normalised the same way as searchKey
    heard: text("heard").notNull(), // as heard, for display
    seen: integer("seen").notNull().default(1),
    ignored: boolean("ignored").notNull().default(false),
    lastSeen: timestamp("last_seen", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("heard_misses_clinic_kind_key_uq").on(t.clinicId, t.kind, t.heardKey)],
);

export const prescriptions = pgTable(
  "prescriptions",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull().references(() => clinics.id),
    // Null only for training examples (status "example"): a dictation + its corrected result, no patient.
    patientId: uuid("patient_id").references(() => patients.id),
    doctorId: uuid("doctor_id").notNull().references(() => doctors.id),
    status: prescriptionStatusEnum("status").notNull().default("draft"),
    transcript: text("transcript"), // raw speech-to-text output, kept for audit and parser tuning
    reviewDate: date("review_date"),
    reviewAfterDays: integer("review_after_days"), // as dictated; reviewDate is the actual date
    notes: text("notes"),
    createdAt: createdAt(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  },
  (t) => [index("prescriptions_patient_idx").on(t.clinicId, t.patientId, t.createdAt)],
);

export const prescriptionItems = pgTable("prescription_items", {
  id: id(),
  clinicId: uuid("clinic_id").notNull().references(() => clinics.id),
  prescriptionId: uuid("prescription_id")
    .notNull()
    .references(() => prescriptions.id, { onDelete: "cascade" }),
  drugId: uuid("drug_id").references(() => drugs.id), // null when not in the catalogue yet
  drugText: text("drug_text").notNull(), // name as printed
  // Morning-noon-night counts, e.g. 1-0-1; 0.5 = half tablet. Null when a frequency like SOS is used.
  doseMorning: numeric("dose_morning", { precision: 4, scale: 2 }),
  doseNoon: numeric("dose_noon", { precision: 4, scale: 2 }),
  doseNight: numeric("dose_night", { precision: 4, scale: 2 }),
  frequency: text("frequency"), // SOS, STAT, weekly ... when not a morning-noon-night pattern
  doseQuantity: text("dose_quantity"), // "5 ml", "2 puffs"
  durationDays: integer("duration_days"),
  durationText: text("duration_text"), // "continue", "till review"
  food: foodEnum("food"),
  instructions: text("instructions"),
  sortOrder: integer("sort_order").notNull().default(0),
});

// A patient's visit on one day: their token and where they are in the queue.
// waiting -> with_doctor -> done, or no_show. Vitals are optional and belong to a visit.
export const visitStatusEnum = pgEnum("visit_status", ["waiting", "with_doctor", "done", "no_show"]);

export const visits = pgTable(
  "visits",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull().references(() => clinics.id),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id),
    visitDate: date("visit_date").notNull(), // in the hospital's time zone
    tokenNo: integer("token_no").notNull(), // 1, 2, 3 ... each day
    status: visitStatusEnum("status").notNull().default("waiting"),
    prescriptionId: uuid("prescription_id").references(() => prescriptions.id, { onDelete: "set null" }),
    arrivedAt: timestamp("arrived_at", { withTimezone: true }).notNull().defaultNow(),
    calledAt: timestamp("called_at", { withTimezone: true }), // doctor called them in
    completedAt: timestamp("completed_at", { withTimezone: true }), // prescription confirmed / marked no-show
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("visits_clinic_day_token_uq").on(t.clinicId, t.visitDate, t.tokenNo),
    index("visits_clinic_day_status_idx").on(t.clinicId, t.visitDate, t.status),
    index("visits_patient_idx").on(t.clinicId, t.patientId, t.visitDate),
  ],
);

// Vitals taken before the patient sees the doctor (usually by the nurse). Optional; part of a visit.
export const vitals = pgTable(
  "vitals",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull().references(() => clinics.id),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id),
    visitId: uuid("visit_id")
      .notNull()
      .references(() => visits.id, { onDelete: "cascade" }),
    prescriptionId: uuid("prescription_id").references(() => prescriptions.id, { onDelete: "set null" }),
    recordedBy: text("recorded_by"), // nurse's name, until staff logins exist
    heightCm: numeric("height_cm", { precision: 5, scale: 1 }),
    weightKg: numeric("weight_kg", { precision: 5, scale: 1 }),
    temperatureF: numeric("temperature_f", { precision: 4, scale: 1 }),
    pulse: integer("pulse"), // beats / min
    bpSystolic: integer("bp_systolic"), // mmHg
    bpDiastolic: integer("bp_diastolic"),
    spo2: integer("spo2"), // %
    respRate: integer("resp_rate"), // breaths / min
    sugarMgDl: integer("sugar_mg_dl"), // random blood sugar
    notes: text("notes"), // "complains of cough for 3 days"
    createdAt: createdAt(),
  },
  (t) => [
    index("vitals_clinic_patient_idx").on(t.clinicId, t.patientId, t.createdAt),
    index("vitals_prescription_idx").on(t.prescriptionId),
    uniqueIndex("vitals_visit_uq").on(t.visitId), // one set of vitals per visit (saving again corrects it)
  ],
);

export const prescriptionTests = pgTable("prescription_tests", {
  id: id(),
  clinicId: uuid("clinic_id").notNull().references(() => clinics.id),
  prescriptionId: uuid("prescription_id")
    .notNull()
    .references(() => prescriptions.id, { onDelete: "cascade" }),
  testId: uuid("test_id").references(() => labTests.id),
  testText: text("test_text").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

// Who changed what, when. Medically and legally required for prescriptions.
export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull().references(() => clinics.id),
    actorDoctorId: uuid("actor_doctor_id").references(() => doctors.id),
    entity: text("entity").notNull(), // "prescription", "patient", ...
    entityId: uuid("entity_id").notNull(),
    action: text("action").notNull(), // create, update, confirm
    changes: jsonb("changes"),
    createdAt: createdAt(),
  },
  (t) => [index("audit_entity_idx").on(t.entity, t.entityId)],
);

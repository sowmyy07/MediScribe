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

// What the hospital pays for: "voice" (dictation + AI reader) or "token" (queue, vitals, typed prescriptions).
export const billingPlanEnum = pgEnum("billing_plan", ["voice", "token"]);
// What happens when a hospital's monthly budget is used up.
export const budgetActionEnum = pgEnum("budget_action", ["keep", "pause_ai", "pause_all"]);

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
  // Billing (see src/lib/billing). Set by the super admin, except the budget, which the hospital admin sets.
  plan: billingPlanEnum("plan").notNull().default("voice"),
  serviceFeeInr: integer("service_fee_inr").notNull().default(2000), // per doctor per month
  budgetInr: integer("budget_inr"), // monthly total incl. the service fee; null = no budget
  budgetAlertPct: integer("budget_alert_pct").notNull().default(80),
  budgetAction: budgetActionEnum("budget_action").notNull().default("keep"),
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
    actorUserId: text("actor_user_id").references(() => authUser.id), // who was signed in
    entity: text("entity").notNull(), // "prescription", "patient", ...
    entityId: uuid("entity_id").notNull(),
    action: text("action").notNull(), // create, update, confirm
    changes: jsonb("changes"),
    createdAt: createdAt(),
  },
  (t) => [index("audit_entity_idx").on(t.entity, t.entityId)],
);

// ---------- billing ----------

export const usageServiceEnum = pgEnum("usage_service", ["voice", "ai"]);

// One row per paid call: a recording sent to speech-to-text, or one AI read of a dictation.
// Cost (what we pay the provider) and charge (what the hospital pays) are worked out when the call
// happens, with the rates of that moment, so a later rate change never rewrites an old bill.
export const usageEvents = pgTable(
  "usage_events",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull().references(() => clinics.id),
    service: usageServiceEnum("service").notNull(),
    seconds: numeric("seconds", { precision: 10, scale: 2 }).notNull().default("0"), // voice
    tokensIn: integer("tokens_in").notNull().default(0), // ai: dictation and instructions
    tokensCacheRead: integer("tokens_cache_read").notNull().default(0), // ai: medicine list read from cache
    tokensCacheWrite: integer("tokens_cache_write").notNull().default(0), // ai: medicine list written to cache
    tokensOut: integer("tokens_out").notNull().default(0), // ai: the filled prescription (and thinking)
    model: text("model"),
    costInr: numeric("cost_inr", { precision: 12, scale: 4 }).notNull(),
    chargeInr: numeric("charge_inr", { precision: 12, scale: 4 }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("usage_events_clinic_time_idx").on(t.clinicId, t.createdAt)],
);

// The super admin's settings: provider prices (in dollars), the dollar rate, the markup on usage,
// and the details printed on invoices. Always a single row with id 1.
export const billingSettings = pgTable("billing_settings", {
  id: integer("id").primaryKey().default(1),
  usdInr: numeric("usd_inr", { precision: 8, scale: 2 }).notNull().default("88"),
  markupPct: numeric("markup_pct", { precision: 5, scale: 2 }).notNull().default("10"),
  voicePerMinUsd: numeric("voice_per_min_usd", { precision: 10, scale: 6 }).notNull().default("0.0098"),
  aiInPerMUsd: numeric("ai_in_per_m_usd", { precision: 10, scale: 4 }).notNull().default("4"),
  aiCacheReadPerMUsd: numeric("ai_cache_read_per_m_usd", { precision: 10, scale: 4 }).notNull().default("0.2"),
  aiCacheWritePerMUsd: numeric("ai_cache_write_per_m_usd", { precision: 10, scale: 4 }).notNull().default("5"),
  aiOutPerMUsd: numeric("ai_out_per_m_usd", { precision: 10, scale: 4 }).notNull().default("20"),
  sellerName: text("seller_name"),
  sellerAddress: text("seller_address"),
  sellerPhone: text("seller_phone"),
  sellerEmail: text("seller_email"),
  sellerGstin: text("seller_gstin"),
  sellerUpi: text("seller_upi"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Monthly running costs only the super admin sees: hosting, database, domain...
export const platformCosts = pgTable("platform_costs", {
  id: id(),
  name: text("name").notNull(),
  monthlyInr: numeric("monthly_inr", { precision: 10, scale: 2 }).notNull(),
  createdAt: createdAt(),
});

// The provider's own monthly total, typed in by the super admin, to check against what the app recorded.
export const providerChecks = pgTable(
  "provider_checks",
  {
    id: id(),
    month: date("month").notNull(), // first day of the month
    provider: text("provider").notNull(), // "deepgram" | "anthropic"
    consoleUsd: numeric("console_usd", { precision: 10, scale: 2 }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("provider_checks_month_provider_uq").on(t.month, t.provider)],
);

// A month's bill, frozen when the super admin issues it. Paid is marked by hand.
export const invoices = pgTable(
  "invoices",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull().references(() => clinics.id),
    month: date("month").notNull(), // first day of the month
    number: text("number").notNull(),
    voiceMinutes: numeric("voice_minutes", { precision: 10, scale: 2 }).notNull(),
    voiceInr: numeric("voice_inr", { precision: 12, scale: 2 }).notNull(),
    aiReads: integer("ai_reads").notNull(),
    aiInr: numeric("ai_inr", { precision: 12, scale: 2 }).notNull(),
    doctors: integer("doctors").notNull(),
    feePerDoctorInr: integer("fee_per_doctor_inr").notNull(),
    totalInr: numeric("total_inr", { precision: 12, scale: 2 }).notNull(),
    issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("invoices_clinic_month_uq").on(t.clinicId, t.month), uniqueIndex("invoices_number_uq").on(t.number)],
);

// ---------- logins ----------
// The four tables Better Auth needs (src/lib/auth/auth.ts). Ids are Better Auth's own strings.
const authTime = (name: string) => timestamp(name, { withTimezone: true }).notNull().defaultNow();

export const authUser = pgTable("auth_user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: authTime("created_at"),
  updatedAt: authTime("updated_at"),
});

export const authSession = pgTable(
  "auth_session",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => authUser.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: authTime("created_at"),
    updatedAt: authTime("updated_at"),
  },
  (t) => [index("auth_session_user_idx").on(t.userId)],
);

export const authAccount = pgTable(
  "auth_account",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => authUser.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(), // "credential" = email + password
    password: text("password"), // scrypt hash
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    createdAt: authTime("created_at"),
    updatedAt: authTime("updated_at"),
  },
  (t) => [index("auth_account_user_idx").on(t.userId)],
);

export const authVerification = pgTable(
  "auth_verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(), // e.g. a password-reset token
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: authTime("created_at"),
    updatedAt: authTime("updated_at"),
  },
  (t) => [index("auth_verification_identifier_idx").on(t.identifier)],
);

// Who works at a hospital and what they may do. One person works at one hospital.
// admin: everything incl. staff and the bill; doctor: patients and prescriptions; front_desk: queue,
// patients, vitals, printing. An admin linked to a doctor row also writes prescriptions.
export const staffRoleEnum = pgEnum("staff_role", ["admin", "doctor", "front_desk"]);
export const staffStatusEnum = pgEnum("staff_status", ["invited", "active", "removed"]);

export const staff = pgTable(
  "staff",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull().references(() => clinics.id),
    email: text("email").notNull(), // lower case
    name: text("name"), // filled when the invite is accepted
    role: staffRoleEnum("role").notNull(),
    status: staffStatusEnum("status").notNull().default("invited"),
    userId: text("user_id").references(() => authUser.id),
    doctorId: uuid("doctor_id").references(() => doctors.id), // set for doctors (and doctor-admins)
    linkNewDoctor: boolean("link_new_doctor").notNull().default(false), // make a doctor row on accept
    inviteTokenHash: text("invite_token_hash"), // sha256 of the link token; cleared on accept
    inviteExpiresAt: timestamp("invite_expires_at", { withTimezone: true }),
    invitedBy: text("invited_by"), // name shown on the invite page
    lastSignInAt: timestamp("last_sign_in_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("staff_email_live_uq").on(t.email).where(sql`${t.status} <> 'removed'`),
    uniqueIndex("staff_doctor_live_uq").on(t.doctorId).where(sql`${t.status} <> 'removed' and ${t.doctorId} is not null`),
    uniqueIndex("staff_invite_token_uq").on(t.inviteTokenHash),
    index("staff_clinic_idx").on(t.clinicId),
    index("staff_user_idx").on(t.userId),
  ],
);

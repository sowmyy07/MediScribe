"use server";
// Every write the app makes. Each action checks its input and only touches the current clinic's rows.

import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/db/client";
import { aliases, auditLog, clinics, doctors, drugs, heardMisses, labTests, patients, prescriptionItems, prescriptions, prescriptionTests, speechFixes, visits, vitals } from "@/db/schema";
import { contrastWithWhite, isHex, LOGO_DATA_URL, MAX_LOGO_BYTES } from "@/lib/clinic/branding";
import { forgetCurrentContext, getCurrentContext, requireAdmin, requirePrescriber } from "@/lib/current-clinic";
import { nextPatientNo } from "@/lib/numbering";
import { ensureVisit, moveVisitTo, openVisit, queueVisit, seenWithoutRx, type VisitStatus } from "@/lib/visits";
import { toSearchKey } from "@/lib/rx-parser/normalize";
import { applyFixes, fixKey } from "@/lib/stt/fixes";
import { forgetMisses } from "@/lib/stt/learning";
import { type Option, saveDraftSchema } from "@/lib/rx/draft";
import { VITALS, type VitalKey } from "@/lib/vitals/ranges";

/** Today + n days as YYYY-MM-DD in the clinic's time zone. */
function dateAfter(days: number, timeZone: string): string {
  const d = new Date(Date.now() + days * 86_400_000);
  return d.toLocaleDateString("en-CA", { timeZone });
}

// ---------- patients ----------

const patientSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  age: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Number(v)))
    .pipe(z.number().int().min(0).max(120).nullable()),
  sex: z.enum(["", "M", "F", "O"]),
  phone: z
    .string()
    .trim()
    .transform((v) => v.replace(/\D/g, ""))
    .pipe(z.string().max(15)),
});

export async function createPatient(_prev: { error?: string } | undefined, form: FormData) {
  const parsed = patientSchema.safeParse({
    name: form.get("name") ?? "",
    age: form.get("age") ?? "",
    sex: form.get("sex") ?? "",
    phone: form.get("phone") ?? "",
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const { clinic, doctor, me } = await getCurrentContext();
  const p = parsed.data;
  const row = await db.transaction(async (tx) => {
    const patientNo = await nextPatientNo(tx, clinic.id);
    const [created] = await tx
      .insert(patients)
      .values({ clinicId: clinic.id, patientNo, name: p.name, ageYears: p.age, sex: p.sex || null, phone: p.phone || null })
      .returning({ id: patients.id });
    await tx.insert(auditLog).values({
      clinicId: clinic.id,
      actorDoctorId: me.canPrescribe ? doctor.id : null, actorUserId: me.userId,
      entity: "patient",
      entityId: created.id,
      action: "create",
      changes: { ...p, patientNo },
    });
    return created;
  });
  // The nurse's screen adds a patient and goes straight on to their vitals.
  redirect(form.get("next") === "vitals" ? `/vitals/${row.id}` : `/patients/${row.id}`);
}

// ---------- catalogue ----------

const newItemSchema = z.object({
  kind: z.enum(["drug", "test"]),
  name: z.string().trim().min(2).max(80),
  form: z.string().trim().max(20).optional(),
});

/** "Add as new medicine / test": the doctor confirmed it is real, so it joins this clinic's catalogue. */
export async function addCatalogueItem(input: z.input<typeof newItemSchema>): Promise<Option | { error: string }> {
  const parsed = newItemSchema.safeParse(input);
  if (!parsed.success) return { error: "Name must be 2 to 80 characters" };
  const { clinic } = await requirePrescriber();
  const { kind, name, form } = parsed.data;
  const searchKey = toSearchKey(name);

  if (kind === "drug") {
    const [existing] = await db
      .select({ id: drugs.id, name: drugs.brandName })
      .from(drugs)
      .where(and(eq(drugs.searchKey, searchKey), or(isNull(drugs.clinicId), eq(drugs.clinicId, clinic.id))))
      .limit(1);
    if (existing) return existing;
    const [row] = await db
      .insert(drugs)
      .values({ clinicId: clinic.id, brandName: name, form: form || null, searchKey })
      .returning({ id: drugs.id, name: drugs.brandName });
    return row;
  }

  const [existing] = await db
    .select({ id: labTests.id, name: labTests.code })
    .from(labTests)
    .where(and(eq(labTests.searchKey, searchKey), or(isNull(labTests.clinicId), eq(labTests.clinicId, clinic.id))))
    .limit(1);
  if (existing) return existing;
  const [row] = await db
    .insert(labTests)
    .values({ clinicId: clinic.id, code: name, category: "other", searchKey })
    .returning({ id: labTests.id, name: labTests.code });
  return row;
}

// ---------- prescriptions ----------

export async function savePrescription(input: unknown): Promise<{ id: string } | { error: string }> {
  const parsed = saveDraftSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const rx = parsed.data;
  if (rx.medicines.length === 0 && rx.tests.length === 0) return { error: "Add at least one medicine or test" };

  const { clinic, doctor, me } = await requirePrescriber();
  const isExample = rx.mode === "example";
  if (isExample && !rx.transcript.trim()) return { error: "Dictate or type the prescription first" };

  let patientId: string | null = null;
  if (!isExample) {
    const [patient] = rx.patientId
      ? await db
          .select({ id: patients.id })
          .from(patients)
          .where(and(eq(patients.id, rx.patientId), eq(patients.clinicId, clinic.id)))
      : [];
    if (!patient) return { error: "Patient not found" };
    patientId = patient.id;
  }

  // Only catalogue rows this clinic can see may be referenced.
  const drugIds = [...new Set(rx.medicines.map((m) => m.drugId))];
  const testIds = [...new Set(rx.tests.map((t) => t.testId))];
  const drugRows = drugIds.length
    ? await db
        .select({ id: drugs.id, searchKey: drugs.searchKey, form: drugs.form })
        .from(drugs)
        .where(and(inArray(drugs.id, drugIds), or(isNull(drugs.clinicId), eq(drugs.clinicId, clinic.id))))
    : [];
  const testRows = testIds.length
    ? await db
        .select({ id: labTests.id, searchKey: labTests.searchKey })
        .from(labTests)
        .where(and(inArray(labTests.id, testIds), or(isNull(labTests.clinicId), eq(labTests.clinicId, clinic.id))))
    : [];
  if (drugRows.length !== drugIds.length || testRows.length !== testIds.length) {
    return { error: "A medicine or test is not in the catalogue" };
  }
  const drugKey = new Map(drugRows.map((d) => [d.id, d.searchKey]));
  const drugForm = new Map(drugRows.map((d) => [d.id, d.form]));
  const testKey = new Map(testRows.map((t) => [t.id, t.searchKey]));

  const id = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(prescriptions)
      .values({
        clinicId: clinic.id,
        patientId,
        doctorId: doctor.id,
        status: isExample ? "example" : "confirmed",
        transcript: rx.transcript || null,
        reviewDate: rx.reviewAfterDays && !isExample ? dateAfter(rx.reviewAfterDays, clinic.timezone) : null,
        reviewAfterDays: rx.reviewAfterDays,
        notes: rx.clinicalNotes || null,
        confirmedAt: new Date(),
      })
      .returning({ id: prescriptions.id });

    if (rx.medicines.length) {
      await tx.insert(prescriptionItems).values(
        rx.medicines.map((m, i) => {
          // Printed as "TAB DOLO 650": the spoken form wins, else the catalogue's form.
          const form = m.form || drugForm.get(m.drugId) || "";
          return {
            clinicId: clinic.id,
            prescriptionId: row.id,
            drugId: m.drugId,
            drugText: form ? `${form} ${m.drugName}` : m.drugName,
            doseMorning: m.frequency ? null : String(m.morning),
            doseNoon: m.frequency ? null : String(m.noon),
            doseNight: m.frequency ? null : String(m.night),
            frequency: m.frequency || null,
            doseQuantity: m.quantity || null,
            durationDays: m.durationDays,
            durationText: m.durationText || null,
            food: m.food || null,
            sortOrder: i,
          };
        }),
      );
    }
    if (rx.tests.length) {
      await tx.insert(prescriptionTests).values(
        rx.tests.map((t, i) => ({ clinicId: clinic.id, prescriptionId: row.id, testId: t.testId, testText: t.testName, sortOrder: i })),
      );
    }

    // Close today's visit for this patient (or record one if they went straight in): it leaves the queue,
    // and its vitals now belong to this prescription.
    if (patientId) {
      const visit =
        (await openVisit(clinic.id, patientId, clinic.timezone, tx)) ??
        (await seenWithoutRx(tx, clinic.id, patientId, clinic.timezone)) ??
        (await ensureVisit(tx, clinic.id, patientId, clinic.timezone)).visit;
      await tx
        .update(visits)
        .set({ status: "done", prescriptionId: row.id, completedAt: visit.completedAt ?? new Date(), calledAt: visit.calledAt ?? new Date() })
        .where(eq(visits.id, visit.id));
      await tx.update(vitals).set({ prescriptionId: row.id }).where(eq(vitals.visitId, visit.id));
    }

    // Learn from corrections: when what was heard is not the chosen item's own name, remember the pair.
    const learned = [
      ...rx.medicines
        .filter((m) => m.heard && toSearchKey(m.heard) !== drugKey.get(m.drugId))
        .map((m) => ({ clinicId: clinic.id, kind: "drug" as const, heardKey: toSearchKey(m.heard), drugId: m.drugId })),
      ...rx.tests
        .filter((t) => t.heard && toSearchKey(t.heard) !== testKey.get(t.testId))
        .map((t) => ({ clinicId: clinic.id, kind: "test" as const, heardKey: toSearchKey(t.heard), testId: t.testId })),
    ].filter((a) => a.heardKey.length >= 2);
    for (const a of learned) {
      await tx
        .insert(aliases)
        .values(a)
        .onConflictDoUpdate({
          target: [aliases.clinicId, aliases.kind, aliases.heardKey],
          set: { drugId: "drugId" in a ? a.drugId : null, testId: "testId" in a ? a.testId : null },
        });
    }
    // Names now resolved to a medicine or test are no longer "could not match" on the Training page.
    await forgetMisses(tx, clinic.id, [
      ...rx.medicines.filter((m) => m.drugId && m.heard).map((m) => ({ kind: "drug" as const, heardKey: toSearchKey(m.heard) })),
      ...rx.tests.filter((t) => t.testId && t.heard).map((t) => ({ kind: "test" as const, heardKey: toSearchKey(t.heard) })),
    ]);

    await tx.insert(auditLog).values({
      clinicId: clinic.id,
      actorDoctorId: me.canPrescribe ? doctor.id : null, actorUserId: me.userId,
      entity: "prescription",
      entityId: row.id,
      action: isExample ? "example" : "confirm",
      changes: { medicines: rx.medicines, tests: rx.tests, reviewAfterDays: rx.reviewAfterDays, notes: rx.clinicalNotes, learned: learned.length },
    });
    return row.id;
  });

  return { id };
}

// ---------- settings ----------

/** Blank space kept for the letterpad's own header (top) or footer (bottom), set from the print page. */
export async function updateLetterpadMargin(mm: number, edge: "top" | "bottom" = "top") {
  const value = Math.round(Number(mm));
  const max = edge === "top" ? 150 : 100;
  if (!Number.isFinite(value) || value < 0 || value > max) return;
  const { clinic, me } = await getCurrentContext();
  if (!me.isAdmin && !me.canPrescribe) return; // front desk prints but doesn't move the letterpad
  await db
    .update(clinics)
    .set(edge === "top" ? { letterpadTopMarginMm: value } : { letterpadBottomMarginMm: value })
    .where(eq(clinics.id, clinic.id));
  forgetCurrentContext();
}

// ---------- training ----------

/** Deletes a wrong training example. Only examples, never a patient's prescription. */
export async function deleteExample(id: string) {
  if (!z.uuid().safeParse(id).success) return;
  const { clinic, doctor, me } = await requirePrescriber();
  const gone = await db
    .delete(prescriptions)
    .where(and(eq(prescriptions.id, id), eq(prescriptions.clinicId, clinic.id), eq(prescriptions.status, "example")))
    .returning({ id: prescriptions.id });
  if (gone.length) {
    await db.insert(auditLog).values({ clinicId: clinic.id, actorDoctorId: me.canPrescribe ? doctor.id : null, actorUserId: me.userId, entity: "prescription", entityId: id, action: "delete_example" });
  }
  revalidatePath("/training");
}

// ---------- hospital settings (each hospital's own details; the engine is shared) ----------

function isTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => v || null);

const settingsSchema = z.object({
  name: z.string().trim().min(2, "Hospital name is required").max(100),
  tagline: optionalText(100),
  address: optionalText(300),
  phone: optionalText(40),
  email: z.union([z.literal(""), z.email("Email looks wrong")]).transform((v) => v || null),
  brandColor: z
    .string()
    .refine(isHex, "Pick a colour")
    .refine((v) => contrastWithWhite(v) >= 3, "That colour is too light for white text. Pick a darker one."),
  timezone: z.string().refine(isTimeZone, "Unknown time zone"),
  letterpadMode: z.enum(["preprinted", "plain"]),
  letterpadTopMarginMm: z.coerce.number().int().min(0).max(150),
  letterpadBottomMarginMm: z.coerce.number().int().min(0).max(100),
  rxFooter: optionalText(200),
  patientIdPrefix: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => /^[A-Z0-9]{0,6}$/.test(v), "Patient ID prefix: up to 6 letters or digits")
    .transform((v) => v || null),
  // "" keeps the current logo, "remove" deletes it, otherwise a new small image as a data: URL
  logo: z
    .string()
    .refine((v) => v === "" || v === "remove" || (LOGO_DATA_URL.test(v) && v.length <= MAX_LOGO_BYTES * 1.4), "Logo must be a PNG, JPG or WebP under 300 KB"),
  doctorName: z.string().trim().min(2, "Doctor name is required").max(100),
  qualification: optionalText(100),
  registrationNo: optionalText(50),
});

export type SettingsState = { error?: string; saved?: boolean } | undefined;

export async function updateClinicSettings(_prev: SettingsState, form: FormData): Promise<SettingsState> {
  const parsed = settingsSchema.safeParse(Object.fromEntries([...form.keys()].map((k) => [k, form.get(k) ?? ""])));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { clinic, doctor, me } = await requireAdmin();
  const { logo, doctorName, qualification, registrationNo, ...fields } = parsed.data;

  await db.transaction(async (tx) => {
    await tx
      .update(clinics)
      .set({ ...fields, ...(logo === "remove" ? { logoDataUrl: null } : logo ? { logoDataUrl: logo } : {}) })
      .where(eq(clinics.id, clinic.id));
    await tx.update(doctors).set({ name: doctorName, qualification, registrationNo }).where(eq(doctors.id, doctor.id));
    await tx.insert(auditLog).values({
      clinicId: clinic.id,
      actorDoctorId: me.canPrescribe ? doctor.id : null, actorUserId: me.userId,
      entity: "clinic",
      entityId: clinic.id,
      action: "update",
      changes: { ...fields, logoChanged: Boolean(logo), doctorName, qualification, registrationNo },
    });
  });
  forgetCurrentContext();
  revalidatePath("/", "layout");
  return { saved: true };
}

// ---------- vitals (entered by the nurse before the doctor sees the patient) ----------

/** "", or a number inside the field's accepted range. */
const vitalField = (key: VitalKey) => {
  const d = VITALS[key];
  return z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Number(v)))
    .pipe(
      z
        .number({ message: `${d.label} must be a number` })
        .min(d.min, `${d.label} looks wrong (${d.min}–${d.max} ${d.unit})`)
        .max(d.max, `${d.label} looks wrong (${d.min}–${d.max} ${d.unit})`)
        .refine((n) => d.decimals || Number.isInteger(n), `${d.label} must be a whole number`)
        .nullable(),
    );
};

const vitalsSchema = z.object({
  patientId: z.uuid(),
  recordedBy: optionalText(60),
  notes: optionalText(300),
  ...(Object.fromEntries(Object.keys(VITALS).map((k) => [k, vitalField(k as VitalKey)])) as Record<VitalKey, ReturnType<typeof vitalField>>),
});

export type VitalsState = { error?: string } | undefined;

/** Saves the nurse's vitals. A second save for the same waiting visit corrects it instead of adding another. */
export async function saveVitals(_prev: VitalsState, form: FormData): Promise<VitalsState> {
  const raw = Object.fromEntries([...form.keys()].map((k) => [k, String(form.get(k) ?? "")]));
  const parsed = vitalsSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { patientId, recordedBy, notes, ...values } = parsed.data;

  const { clinic, doctor, me } = await getCurrentContext();
  const row = {
    recordedBy,
    notes,
    heightCm: values.heightCm === null ? null : String(values.heightCm),
    weightKg: values.weightKg === null ? null : String(values.weightKg),
    temperatureF: values.temperatureF === null ? null : String(values.temperatureF),
    pulse: values.pulse,
    bpSystolic: values.bpSystolic,
    bpDiastolic: values.bpDiastolic,
    spo2: values.spo2,
    respRate: values.respRate,
    sugarMgDl: values.sugarMgDl,
  };
  // Two round trips: the visit (with a token if the patient is not in today's queue yet), then the vitals.
  const visit = await queueVisit(clinic.id, patientId, clinic.timezone);
  if (!visit) return { error: "Patient not found" };
  // One set of vitals per visit: saving again corrects it.
  const [saved] = await db
    .insert(vitals)
    .values({ clinicId: clinic.id, patientId, visitId: visit.id, ...row })
    .onConflictDoUpdate({ target: vitals.visitId, set: row })
    .returning({ id: vitals.id, created: sql<boolean>`(xmax = 0)` });
  // The audit row is written after the response is sent, so the nurse does not wait for it.
  after(() =>
    db.insert(auditLog).values({
      clinicId: clinic.id,
      actorDoctorId: me.canPrescribe ? doctor.id : null, actorUserId: me.userId,
      entity: "vitals",
      entityId: saved.id,
      action: saved.created ? "create" : "update",
      changes: { ...values, recordedBy, notes },
    }),
  );

  revalidatePath("/vitals");
  revalidatePath("/");
  redirect(form.get("back") === "patient" ? `/patients/${patientId}` : `/vitals?saved=${patientId}`);
}

// ---------- queue ----------

/** Front desk: puts the patient in today's queue with a token, without vitals. */
export async function addToQueue(form: FormData) {
  const patientId = z.uuid().safeParse(form.get("patientId"));
  if (!patientId.success) return;
  const { clinic, doctor, me } = await getCurrentContext();
  const visit = await queueVisit(clinic.id, patientId.data, clinic.timezone);
  if (!visit) return;
  if (visit.created) {
    after(() =>
      db.insert(auditLog).values({ clinicId: clinic.id, actorDoctorId: me.canPrescribe ? doctor.id : null, actorUserId: me.userId, entity: "visit", entityId: visit.id, action: "create", changes: { tokenNo: visit.tokenNo } }),
    );
  }
  revalidatePath("/vitals");
  revalidatePath("/");
  redirect(`/vitals?saved=${patientId.data}`);
}

async function moveVisit(visitId: string, to: VisitStatus) {
  if (!z.uuid().safeParse(visitId).success) return null;
  const { clinic, doctor } = await getCurrentContext();
  const moved = await moveVisitTo(clinic.id, doctor.id, visitId, to);
  revalidatePath("/");
  revalidatePath("/vitals");
  return moved;
}

/** Doctor calls the patient in: they show as "With doctor" and the prescription screen opens. */
export async function callIn(visitId: string, patientId?: string) {
  const moved = await moveVisit(visitId, "with_doctor");
  const id = moved?.patientId ?? patientId;
  if (id) redirect(`/patients/${id}`);
}

export async function markNoShow(visitId: string) {
  await moveVisit(visitId, "no_show");
}

/** Doctor marks the patient as seen (with or without a prescription). */
export async function markSeen(visitId: string) {
  await moveVisit(visitId, "done");
}

export async function backToQueue(visitId: string) {
  await moveVisit(visitId, "waiting");
}

// ---------- training: what the reader has learned ----------

const idSchema = z.uuid();

/** Teach a name it could not match: "when you hear this, it is that medicine (or test)". */
export async function teachMiss(missId: string, optionId: string): Promise<{ error?: string }> {
  if (!idSchema.safeParse(missId).success || !idSchema.safeParse(optionId).success) return { error: "Invalid request" };
  const { clinic } = await requirePrescriber();
  const [miss] = await db.select().from(heardMisses).where(and(eq(heardMisses.id, missId), eq(heardMisses.clinicId, clinic.id)));
  if (!miss) return { error: "Already taught" };
  const target = miss.kind === "drug" ? { drugId: optionId, testId: null } : { drugId: null, testId: optionId };
  await db.transaction(async (tx) => {
    await tx
      .insert(aliases)
      .values({ clinicId: clinic.id, kind: miss.kind, heardKey: miss.heardKey, ...target })
      .onConflictDoUpdate({ target: [aliases.clinicId, aliases.kind, aliases.heardKey], set: target });
    await tx.delete(heardMisses).where(eq(heardMisses.id, miss.id));
  });
  revalidatePath("/training");
  return {};
}

export async function ignoreMiss(missId: string) {
  if (!idSchema.safeParse(missId).success) return;
  const { clinic } = await requirePrescriber();
  await db.update(heardMisses).set({ ignored: true }).where(and(eq(heardMisses.id, missId), eq(heardMisses.clinicId, clinic.id)));
  revalidatePath("/training");
}

/** Keep (start using), ignore or remove a word fix. */
export async function setFix(fixId: string, to: "active" | "ignored" | "remove") {
  if (!idSchema.safeParse(fixId).success) return;
  const { clinic } = await requirePrescriber();
  const where = and(eq(speechFixes.id, fixId), eq(speechFixes.clinicId, clinic.id));
  if (to === "remove") await db.delete(speechFixes).where(where);
  else await db.update(speechFixes).set({ status: to, updatedAt: new Date() }).where(where);
  revalidatePath("/training");
}

const fixSchema = z.object({
  heard: z.string().trim().min(2, "Type what it hears").max(60),
  means: z.string().trim().min(1, "Type what it should be").max(60),
});

export type FixState = { error?: string; saved?: boolean } | undefined;

/** The doctor adds a fix by hand: "it hears 'bede', I mean 'BD'". */
export async function addFix(_prev: FixState, form: FormData): Promise<FixState> {
  const parsed = fixSchema.safeParse({ heard: form.get("heard"), means: form.get("means") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const heard = fixKey(parsed.data.heard);
  const means = parsed.data.means;
  if (applyFixes(means, [{ heard, means }]) !== means) return { error: `"${means}" already contains "${heard}"` };
  const { clinic } = await requirePrescriber();
  await db
    .insert(speechFixes)
    .values({ clinicId: clinic.id, heard, means, status: "active" })
    .onConflictDoUpdate({ target: [speechFixes.clinicId, speechFixes.heard], set: { means, status: "active", updatedAt: new Date() } });
  revalidatePath("/training");
  return { saved: true };
}

/** Forget a learned name (a wrong correction): the word is matched as usual again. */
export async function forgetName(aliasId: string) {
  if (!idSchema.safeParse(aliasId).success) return;
  const { clinic } = await requirePrescriber();
  await db.delete(aliases).where(and(eq(aliases.id, aliasId), eq(aliases.clinicId, clinic.id)));
  revalidatePath("/training");
}

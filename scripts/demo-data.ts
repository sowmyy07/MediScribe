// Made-up patients for demos: past visits over the last months and a realistic queue for today.
// Usage:  npm run demo        (removes earlier demo data, then loads it fresh)
//         npm run demo:clear  (removes only demo data)
// Only patients marked is_demo (and their visits, vitals, prescriptions) are ever removed.
// Against the online database: DATABASE_URL="<supabase url>" npm run demo
import "dotenv/config";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, pool } from "../src/db/client";
import { auditLog, clinics, drugs, labTests, patients, prescriptionItems, prescriptions, prescriptionTests, visits, vitals } from "../src/db/schema";

type Food = "before_food" | "after_food" | "empty_stomach" | "with_food";
interface Med {
  brand: string;
  dose: string; // "1-0-1" or a frequency like "SOS"
  days?: number | "contd";
  food?: Food;
  qty?: string;
}
interface Vitals {
  temperatureF?: number;
  pulse?: number;
  bpSystolic?: number;
  bpDiastolic?: number;
  spo2?: number;
  sugarMgDl?: number;
  weightKg?: number;
  heightCm?: number;
  notes?: string;
}
interface PastVisit {
  daysAgo: number;
  meds: Med[];
  tests?: string[];
  review?: number;
  vitals?: Vitals;
}
interface Today {
  status: "waiting" | "done" | "no_show";
  minutesAgo: number; // when they arrived
  vitals?: Vitals;
  meds?: Med[]; // for "done"
  tests?: string[];
  review?: number;
}
interface DemoPatient {
  name: string;
  age: number;
  sex: "M" | "F";
  phone: string;
  past?: PastVisit[];
  today?: Today;
}

const AF: Food = "after_food";
const BF: Food = "before_food";
const ES: Food = "empty_stomach";

const sugarBp: Med[] = [
  { brand: "Glycomet GP 1", dose: "1-0-1", days: 30, food: BF },
  { brand: "Telma 40", dose: "1-0-0", days: 30, food: AF },
  { brand: "Atorva 10", dose: "0-0-1", days: 30, food: AF },
];

const PATIENTS: DemoPatient[] = [
  {
    name: "Lakshmi Narayanan",
    age: 58,
    sex: "F",
    phone: "9000000101",
    past: [
      { daysAgo: 92, meds: sugarBp, tests: ["HbA1c", "Lipid Profile", "RFT"], review: 30, vitals: { bpSystolic: 152, bpDiastolic: 94, sugarMgDl: 238, weightKg: 71, heightCm: 156 } },
      { daysAgo: 61, meds: sugarBp, review: 30, vitals: { bpSystolic: 140, bpDiastolic: 88, sugarMgDl: 186, weightKg: 70 } },
      { daysAgo: 30, meds: sugarBp, tests: ["FBS", "PPBS"], review: 30, vitals: { bpSystolic: 136, bpDiastolic: 86, sugarMgDl: 164, weightKg: 69 } },
    ],
    today: { status: "waiting", minutesAgo: 40, vitals: { bpSystolic: 148, bpDiastolic: 92, sugarMgDl: 212, pulse: 84, weightKg: 69, notes: "Sugar review, feeling tired" } },
  },
  {
    name: "Arjun Kumar",
    age: 32,
    sex: "M",
    phone: "9000000102",
    today: { status: "waiting", minutesAgo: 34, vitals: { temperatureF: 101.6, pulse: 104, spo2: 96, bpSystolic: 118, bpDiastolic: 76, notes: "Fever and body pain for 2 days" } },
  },
  {
    name: "Priya Raman",
    age: 27,
    sex: "F",
    phone: "9000000103",
    past: [
      { daysAgo: 120, meds: [{ brand: "Thyronorm 25", dose: "1-0-0", days: "contd", food: ES }], tests: ["TSH"], review: 60 },
      { daysAgo: 48, meds: [{ brand: "Thyronorm 50", dose: "1-0-0", days: "contd", food: ES }], tests: ["TSH"], review: 45 },
    ],
    today: { status: "waiting", minutesAgo: 25 },
  },
  {
    name: "Mohammed Irfan",
    age: 45,
    sex: "M",
    phone: "9000000104",
    past: [
      {
        daysAgo: 21,
        meds: [
          { brand: "Pan D", dose: "1-0-0", days: 14, food: BF },
          { brand: "Digene", dose: "SOS", qty: "10 ml" },
        ],
        review: 14,
      },
    ],
    today: { status: "waiting", minutesAgo: 18, vitals: { bpSystolic: 126, bpDiastolic: 82, pulse: 76, temperatureF: 98.4, spo2: 98, notes: "Acidity better, occasional bloating" } },
  },
  {
    name: "Kavitha S",
    age: 8,
    sex: "F",
    phone: "9000000105",
    today: { status: "waiting", minutesAgo: 9, vitals: { temperatureF: 100.8, pulse: 112, spo2: 97, weightKg: 24, notes: "Cough and cold for 3 days" } },
  },
  {
    name: "Rajesh Babu",
    age: 50,
    sex: "M",
    phone: "9000000106",
    past: [{ daysAgo: 64, meds: [{ brand: "Amlong 5", dose: "1-0-0", days: 30 }, { brand: "Ecosprin 75", dose: "0-1-0", days: 30, food: AF }], tests: ["ECG", "Lipid Profile"], review: 60, vitals: { bpSystolic: 158, bpDiastolic: 98 } }],
    today: { status: "done", minutesAgo: 95, vitals: { bpSystolic: 138, bpDiastolic: 88, pulse: 80 }, meds: [{ brand: "Amlong 5", dose: "1-0-0", days: 60 }, { brand: "Ecosprin 75", dose: "0-1-0", days: 60, food: AF }], review: 60 },
  },
  {
    name: "Meena Krishnan",
    age: 35,
    sex: "F",
    phone: "9000000107",
    today: {
      status: "done",
      minutesAgo: 70,
      vitals: { temperatureF: 99.6, pulse: 88, notes: "Sore throat, ear pain" },
      meds: [
        { brand: "Augmentin 625 Duo", dose: "1-0-1", days: 5, food: AF },
        { brand: "Dolo 650", dose: "SOS" },
        { brand: "Cetzine 10", dose: "0-0-1", days: 5 },
      ],
      tests: ["CBC"],
      review: 5,
    },
  },
  {
    name: "Suresh P",
    age: 62,
    sex: "M",
    phone: "9000000108",
    past: [
      { daysAgo: 150, meds: [{ brand: "Telma H", dose: "1-0-0", days: 30 }, { brand: "Rosuvas 10", dose: "0-0-1", days: 30 }], tests: ["Lipid Profile"], review: 30 },
      { daysAgo: 88, meds: [{ brand: "Telma H", dose: "1-0-0", days: 60 }, { brand: "Rosuvas 10", dose: "0-0-1", days: 60 }], review: 60 },
    ],
    today: { status: "no_show", minutesAgo: 60 },
  },
  { name: "Anitha Devi", age: 41, sex: "F", phone: "9000000109", past: [{ daysAgo: 12, meds: [{ brand: "Zerodol SP", dose: "1-0-1", days: 5, food: AF }, { brand: "Pan 40", dose: "1-0-0", days: 5, food: BF }], review: 7 }] },
  { name: "Venkatesh R", age: 29, sex: "M", phone: "9000000110", past: [{ daysAgo: 7, meds: [{ brand: "Azithral 500", dose: "1-0-0", days: 3, food: AF }, { brand: "Montair LC", dose: "0-0-1", days: 7 }], tests: ["CBC", "CRP"], review: 5 }] },
  { name: "Divya Shankar", age: 24, sex: "F", phone: "9000000111", past: [{ daysAgo: 35, meds: [{ brand: "Meftal Spas", dose: "SOS" }, { brand: "Shelcal 500", dose: "0-1-0", days: 30, food: AF }], tests: ["USG Pelvis", "Vitamin D"] }] },
  { name: "Ganesh Moorthy", age: 55, sex: "M", phone: "9000000112", past: [{ daysAgo: 40, meds: [{ brand: "Glycomet 500", dose: "1-0-1", days: 30, food: AF }, { brand: "Neurobion Forte", dose: "1-0-0", days: 30 }], tests: ["HbA1c"], review: 30 }, { daysAgo: 10, meds: [{ brand: "Glycomet 500", dose: "1-0-1", days: 30, food: AF }], review: 30 }] },
  { name: "Fathima Begum", age: 47, sex: "F", phone: "9000000113", past: [{ daysAgo: 18, meds: [{ brand: "Ciplox 500", dose: "1-0-1", days: 5, food: AF }, { brand: "Electral", dose: "TDS", days: 3 }], tests: ["Urine Routine", "Urine Culture"], review: 5 }] },
  { name: "Karthik Subramanian", age: 38, sex: "M", phone: "9000000114", past: [{ daysAgo: 55, meds: [{ brand: "Allegra 120", dose: "0-0-1", days: 10 }, { brand: "Ascoril LS", dose: "TDS", days: 5, qty: "5 ml" }] }] },
  { name: "Sangeetha M", age: 31, sex: "F", phone: "9000000115", past: [{ daysAgo: 26, meds: [{ brand: "Limcee 500", dose: "0-1-0", days: 15 }, { brand: "Becosules", dose: "0-1-0", days: 15, food: AF }], tests: ["CBC", "Vitamin B12"] }] },
  { name: "Ramesh Iyer", age: 67, sex: "M", phone: "9000000116", past: [{ daysAgo: 75, meds: [{ brand: "Losar 50", dose: "1-0-0", days: 30 }, { brand: "Ecosprin 75", dose: "0-1-0", days: 30, food: AF }], tests: ["ECG", "Serum Creatinine"], review: 30 }] },
  { name: "Nandhini K", age: 19, sex: "F", phone: "9000000117", past: [{ daysAgo: 4, meds: [{ brand: "Ondem 4", dose: "SOS" }, { brand: "Sporlac", dose: "1-1-1", days: 3, food: AF }, { brand: "Electral", dose: "SOS" }], review: 3 }] },
  { name: "Selvam A", age: 44, sex: "M", phone: "9000000118", past: [{ daysAgo: 100, meds: [{ brand: "Brufen 400", dose: "1-0-1", days: 3, food: AF }, { brand: "Omez 20", dose: "1-0-0", days: 3, food: BF }] }] },
];

const FREQUENCIES = ["SOS", "STAT", "QID", "WEEKLY"];
// "TDS" in the list above is a dose pattern, not a stored frequency.
const PATTERNS: Record<string, string> = { TDS: "1-1-1", BD: "1-0-1", OD: "1-0-0" };

async function getClinic() {
  const id = process.env.CLINIC_ID?.trim();
  const [clinic] = id ? await db.select().from(clinics).where(eq(clinics.id, id)) : await db.select().from(clinics).orderBy(asc(clinics.createdAt)).limit(1);
  if (!clinic) throw new Error("No hospital in the database. Run: npm run db:seed");
  return clinic;
}

async function clear(clinicId: string) {
  const demo = await db.select({ id: patients.id }).from(patients).where(and(eq(patients.clinicId, clinicId), eq(patients.isDemo, true)));
  const ids = demo.map((p) => p.id);
  if (!ids.length) return 0;
  const rxIds = (await db.select({ id: prescriptions.id }).from(prescriptions).where(inArray(prescriptions.patientId, ids))).map((r) => r.id);
  const visitIds = (await db.select({ id: visits.id }).from(visits).where(inArray(visits.patientId, ids))).map((r) => r.id);
  await db.transaction(async (tx) => {
    const touched = [...ids, ...rxIds, ...visitIds];
    if (touched.length) await tx.delete(auditLog).where(inArray(auditLog.entityId, touched));
    await tx.delete(vitals).where(inArray(vitals.patientId, ids));
    await tx.delete(visits).where(inArray(visits.patientId, ids));
    await tx.delete(prescriptions).where(inArray(prescriptions.patientId, ids)); // items and tests go with them
    await tx.delete(patients).where(inArray(patients.id, ids));
  });
  return ids.length;
}

const dayIn = (d: Date, tz: string) => d.toLocaleDateString("en-CA", { timeZone: tz });

async function load(clinic: Awaited<ReturnType<typeof getClinic>>) {
  const tz = clinic.timezone;
  const now = Date.now();
  const drugRows = await db.select().from(drugs).where(isNull(drugs.clinicId));
  const testRows = await db.select().from(labTests).where(isNull(labTests.clinicId));
  const drug = (brand: string) => {
    const d = drugRows.find((x) => x.brandName === brand);
    if (!d) throw new Error(`Medicine "${brand}" is not in the catalogue (run npm run db:seed)`);
    return d;
  };
  const test = (code: string) => {
    const t = testRows.find((x) => x.code === code);
    if (!t) throw new Error(`Test "${code}" is not in the catalogue`);
    return t;
  };

  await db.transaction(async (tx) => {
    const [{ max: maxNo }] = await tx.select({ max: sql<number>`coalesce(max(${patients.patientNo}), 0)::int` }).from(patients).where(eq(patients.clinicId, clinic.id));
    let patientNo = maxNo;
    const nextToken = async (day: string) => {
      const [{ max }] = await tx
        .select({ max: sql<number>`coalesce(max(${visits.tokenNo}), 0)::int` })
        .from(visits)
        .where(and(eq(visits.clinicId, clinic.id), eq(visits.visitDate, day)));
      return max + 1;
    };
    const vitalsRow = (v: Vitals) => ({
      temperatureF: v.temperatureF === undefined ? null : String(v.temperatureF),
      weightKg: v.weightKg === undefined ? null : String(v.weightKg),
      heightCm: v.heightCm === undefined ? null : String(v.heightCm),
      pulse: v.pulse ?? null,
      bpSystolic: v.bpSystolic ?? null,
      bpDiastolic: v.bpDiastolic ?? null,
      spo2: v.spo2 ?? null,
      sugarMgDl: v.sugarMgDl ?? null,
      notes: v.notes ?? null,
      recordedBy: "Demo nurse",
    });

    /** One finished visit: prescription (+ items, tests), the visit record and its vitals. */
    const prescribe = async (patientId: string, at: Date, meds: Med[], tests: string[] = [], review?: number, v?: Vitals, arrived?: Date) => {
      const day = dayIn(at, tz);
      const reviewDate = review ? dayIn(new Date(at.getTime() + review * 86_400_000), tz) : null;
      const [rx] = await tx
        .insert(prescriptions)
        .values({ clinicId: clinic.id, patientId, doctorId: doctorId, status: "confirmed", reviewAfterDays: review ?? null, reviewDate, createdAt: at, confirmedAt: at })
        .returning({ id: prescriptions.id });
      await tx.insert(prescriptionItems).values(
        meds.map((m, i) => {
          const d = drug(m.brand);
          const pattern = PATTERNS[m.dose] ?? (FREQUENCIES.includes(m.dose) ? null : m.dose);
          const [mo, no, ni] = pattern ? pattern.split("-") : [null, null, null];
          return {
            clinicId: clinic.id,
            prescriptionId: rx.id,
            drugId: d.id,
            drugText: d.form ? `${d.form} ${d.brandName}` : d.brandName,
            doseMorning: mo,
            doseNoon: no,
            doseNight: ni,
            frequency: pattern ? null : m.dose,
            doseQuantity: m.qty ?? null,
            durationDays: typeof m.days === "number" ? m.days : null,
            durationText: m.days === "contd" ? "continue" : null,
            food: m.food ?? null,
            sortOrder: i,
          };
        }),
      );
      if (tests.length) {
        await tx.insert(prescriptionTests).values(tests.map((c, i) => ({ clinicId: clinic.id, prescriptionId: rx.id, testId: test(c).id, testText: test(c).code, sortOrder: i })));
      }
      const arrivedAt = arrived ?? new Date(at.getTime() - 20 * 60_000);
      const [visit] = await tx
        .insert(visits)
        .values({ clinicId: clinic.id, patientId, visitDate: day, tokenNo: await nextToken(day), status: "done", prescriptionId: rx.id, arrivedAt, calledAt: new Date(at.getTime() - 8 * 60_000), completedAt: at, createdAt: arrivedAt })
        .returning({ id: visits.id });
      if (v) await tx.insert(vitals).values({ clinicId: clinic.id, patientId, visitId: visit.id, prescriptionId: rx.id, ...vitalsRow(v), createdAt: arrivedAt });
    };

    const [doctorRow] = await tx.execute<{ id: string }>(sql`select id from doctors where clinic_id = ${clinic.id} order by created_at limit 1`).then((r) => r.rows);
    if (!doctorRow) throw new Error("This hospital has no doctor yet");
    const doctorId = doctorRow.id;

    // Today's arrivals in arrival order, so tokens follow the order people came in.
    const ordered = [...PATIENTS].sort((a, b) => (b.today?.minutesAgo ?? -1) - (a.today?.minutesAgo ?? -1));
    for (const p of ordered) {
      const firstSeen = Math.max(0, ...(p.past ?? []).map((v) => v.daysAgo));
      const [row] = await tx
        .insert(patients)
        .values({ clinicId: clinic.id, patientNo: ++patientNo, name: p.name, ageYears: p.age, sex: p.sex, phone: p.phone, isDemo: true, createdAt: new Date(now - firstSeen * 86_400_000 - 3 * 3_600_000) })
        .returning({ id: patients.id });

      for (const v of [...(p.past ?? [])].sort((a, b) => b.daysAgo - a.daysAgo)) {
        await prescribe(row.id, new Date(now - v.daysAgo * 86_400_000 - 2 * 3_600_000), v.meds, v.tests, v.review, v.vitals);
      }

      const t = p.today;
      if (!t) continue;
      const arrived = new Date(now - t.minutesAgo * 60_000);
      if (t.status === "done") {
        await prescribe(row.id, new Date(arrived.getTime() + 15 * 60_000), t.meds ?? [], t.tests, t.review, t.vitals, arrived);
        continue;
      }
      const day = dayIn(arrived, tz);
      const [visit] = await tx
        .insert(visits)
        .values({ clinicId: clinic.id, patientId: row.id, visitDate: day, tokenNo: await nextToken(day), status: t.status, arrivedAt: arrived, completedAt: t.status === "no_show" ? new Date(now - 10 * 60_000) : null, createdAt: arrived })
        .returning({ id: visits.id });
      if (t.vitals) await tx.insert(vitals).values({ clinicId: clinic.id, patientId: row.id, visitId: visit.id, ...vitalsRow(t.vitals), createdAt: arrived });
    }
  });
}

async function main() {
  const clinic = await getClinic();
  const removed = await clear(clinic.id);
  if (removed) console.log(`Removed ${removed} demo patients and their visits from "${clinic.name}"`);
  if (process.argv[2] === "clear") return;
  await load(clinic);
  const waiting = PATIENTS.filter((p) => p.today?.status === "waiting").length;
  console.log(`Loaded ${PATIENTS.length} demo patients into "${clinic.name}": past visits, and today ${waiting} waiting, 2 seen, 1 no-show.`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());

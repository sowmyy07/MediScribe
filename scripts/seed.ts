// Fills an empty database with a demo clinic, a demo doctor and the placeholder catalogue.
// Safe to re-run: skips anything that already exists.
import "dotenv/config";
import { count, isNull } from "drizzle-orm";
import { db, pool } from "../src/db/client";
import { clinics, doctors, drugs, labTests } from "../src/db/schema";
import { SEED_DRUGS, SEED_TESTS } from "../src/db/seed-data";
import { toSearchKey } from "../src/lib/rx-parser/normalize";

async function main() {
  let [clinic] = await db.select().from(clinics).limit(1);
  if (!clinic) {
    [clinic] = await db.insert(clinics).values({ name: "Demo Clinic", address: "Chennai" }).returning();
    await db.insert(doctors).values({ clinicId: clinic.id, name: "Dr. Demo", qualification: "MBBS" });
    console.log("Created demo clinic and doctor");
  }

  const [{ value: drugCount }] = await db.select({ value: count() }).from(drugs).where(isNull(drugs.clinicId));
  if (drugCount === 0) {
    await db.insert(drugs).values(
      SEED_DRUGS.map((d) => ({ brandName: d.brand, genericName: d.generic, form: d.form, searchKey: toSearchKey(d.brand) })),
    );
    console.log(`Inserted ${SEED_DRUGS.length} drugs`);
  }

  const [{ value: testCount }] = await db.select({ value: count() }).from(labTests).where(isNull(labTests.clinicId));
  if (testCount === 0) {
    await db.insert(labTests).values(
      SEED_TESTS.map((t) => ({ code: t.code, fullName: t.fullName, category: t.category, searchKey: toSearchKey(t.code) })),
    );
    console.log(`Inserted ${SEED_TESTS.length} tests`);
  }
  console.log(`Clinic id: ${clinic.id}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());

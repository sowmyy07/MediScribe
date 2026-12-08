// Sets up a new hospital (with its first doctor) for a new installation.
// Usage: npm run clinic:create -- "City Care Hospital" "Dr. Priya Raman"
// Then put the printed CLINIC_ID in that installation's .env and fill in the rest in Settings.
import "dotenv/config";
import { db, pool } from "../src/db/client";
import { clinics, doctors } from "../src/db/schema";

async function main() {
  const [name, doctorName = "Doctor"] = process.argv.slice(2).map((a) => a.trim());
  if (!name || name.length < 2) {
    console.error('Usage: npm run clinic:create -- "Hospital name" "Doctor name"');
    process.exitCode = 1;
    return;
  }
  const [clinic] = await db.insert(clinics).values({ name }).returning({ id: clinics.id });
  await db.insert(doctors).values({ clinicId: clinic.id, name: doctorName });
  console.log(`Created "${name}" with doctor "${doctorName}".\nAdd this to .env:\nCLINIC_ID=${clinic.id}`);
}

main().finally(() => pool.end());

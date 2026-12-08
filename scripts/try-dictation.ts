// Runs a dictation through the parser + matcher and prints what the confirm screen would show.
// Usage: npm run try -- "A to Z NS morning 1 night 1 for 10 days, tests CBC"
import "dotenv/config";
import { db, pool } from "../src/db/client";
import { clinics } from "../src/db/schema";
import { matchDrug, matchTest, splitTestPhrase } from "../src/lib/rx-parser/matcher";
import { parsePrescription } from "../src/lib/rx-parser/parse";

const fmtDose = (d?: { morning: number; noon: number; night: number }) => (d ? `${d.morning}-${d.noon}-${d.night}` : "");

async function main() {
  const text = process.argv.slice(2).join(" ");
  const [clinic] = await db.select().from(clinics).limit(1);
  const rx = parsePrescription(text);

  console.log(`\nHeard: ${text}\n\nMEDICINES`);
  for (const m of rx.medicines) {
    const match = await matchDrug(clinic.id, m.drugText);
    const name = match.best ? `${match.best.name}` : `"${m.drugText}" NOT FOUND`;
    const extras = [fmtDose(m.dose) || m.frequency, m.quantity, m.durationDays && `${m.durationDays} days`, m.durationText, m.food]
      .filter(Boolean)
      .join(" | ");
    console.log(`  ${name.padEnd(26)} [${match.confidence}]  ${extras}`);
  }
  console.log("INVESTIGATIONS");
  const testNames = (await Promise.all(rx.tests.map((t) => splitTestPhrase(clinic.id, t.testText)))).flat();
  for (const name of testNames) {
    const match = await matchTest(clinic.id, name);
    console.log(`  ${(match.best?.name ?? `"${name}" NOT FOUND`).padEnd(26)} [${match.confidence}]`);
  }
  if (rx.reviewAfterDays) console.log(`REVIEW after ${rx.reviewAfterDays} days`);
  for (const w of rx.warnings) console.log(`WARNING: ${w}`);
}

main().finally(() => pool.end());

// What the reader learns from use, kept per hospital:
//  - word fixes ("bede" -> "BD"), suggested from the doctor's edits of the heard text,
//  - names it could not match, for the doctor to teach on the Training page.
// (Medicine and test names learned from corrections live in the aliases table, see savePrescription.)
import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { aliases, drugs, heardMisses, labTests, speechFixes } from "@/db/schema";
import { toSearchKey } from "@/lib/rx-parser/normalize";
import type { Draft } from "@/lib/rx/draft";
import { type WordFix, wordFixes } from "./fixes";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** A suggested fix becomes active by itself once the same correction was made this many times. */
export const AUTO_KEEP_AFTER = 3;

export async function activeFixes(clinicId: string): Promise<WordFix[]> {
  return db
    .select({ heard: speechFixes.heard, means: speechFixes.means })
    .from(speechFixes)
    .where(and(eq(speechFixes.clinicId, clinicId), eq(speechFixes.status, "active")));
}

/** The doctor corrected the heard text: remember each small word replacement as a suggested fix. */
export async function learnFromEdit(clinicId: string, heard: string, edited: string): Promise<number> {
  const found = wordFixes(heard, edited);
  if (!found.length) return 0;
  // A catalogue name replaced by another is the doctor changing the medicine, not a mishearing.
  const keys = found.map((f) => toSearchKey(f.heard));
  const [d, t] = await Promise.all([
    db.select({ k: drugs.searchKey }).from(drugs).where(and(inArray(drugs.searchKey, keys), sql`(${drugs.clinicId} is null or ${drugs.clinicId} = ${clinicId})`)),
    db.select({ k: labTests.searchKey }).from(labTests).where(and(inArray(labTests.searchKey, keys), sql`(${labTests.clinicId} is null or ${labTests.clinicId} = ${clinicId})`)),
  ]);
  const known = new Set([...d, ...t].map((r) => r.k));
  const fixes = found.filter((f) => !known.has(toSearchKey(f.heard)));
  for (const f of fixes) {
    await db
      .insert(speechFixes)
      .values({ clinicId, heard: f.heard, means: f.means })
      .onConflictDoUpdate({
        target: [speechFixes.clinicId, speechFixes.heard],
        set: {
          // The same correction again counts up; a different one starts over.
          seen: sql`case when ${speechFixes.means} = excluded.means then ${speechFixes.seen} + 1 else 1 end`,
          means: sql`case when ${speechFixes.status} = 'suggested' then excluded.means else ${speechFixes.means} end`,
          status: sql`case when ${speechFixes.status} = 'suggested' and ${speechFixes.means} = excluded.means and ${speechFixes.seen} + 1 >= ${AUTO_KEEP_AFTER} then 'active'::speech_fix_status else ${speechFixes.status} end`,
          updatedAt: sql`now()`,
        },
      });
  }
  return fixes.length;
}

/** Names in a fresh dictation that matched nothing: counted so the doctor can teach the common ones. */
export async function recordMisses(clinicId: string, draft: Draft): Promise<void> {
  const misses = [
    ...draft.medicines.filter((m) => !m.drugId && m.heard).map((m) => ({ kind: "drug" as const, heard: m.heard })),
    ...draft.tests.filter((t) => !t.testId && t.heard).map((t) => ({ kind: "test" as const, heard: t.heard })),
  ]
    .map((m) => ({ ...m, heardKey: toSearchKey(m.heard) }))
    .filter((m) => m.heardKey.length >= 2);
  for (const m of misses) {
    await db
      .insert(heardMisses)
      .values({ clinicId, kind: m.kind, heardKey: m.heardKey, heard: m.heard })
      .onConflictDoUpdate({
        target: [heardMisses.clinicId, heardMisses.kind, heardMisses.heardKey],
        set: { seen: sql`${heardMisses.seen} + 1`, lastSeen: sql`now()`, heard: m.heard },
      });
  }
}

/** Once a heard name is learned (corrected in a prescription or taught), it is no longer a miss. */
export async function forgetMisses(tx: Tx | typeof db, clinicId: string, learned: { kind: "drug" | "test"; heardKey: string }[]) {
  for (const kind of ["drug", "test"] as const) {
    const keys = learned.filter((l) => l.kind === kind).map((l) => l.heardKey);
    if (keys.length) await tx.delete(heardMisses).where(and(eq(heardMisses.clinicId, clinicId), eq(heardMisses.kind, kind), inArray(heardMisses.heardKey, keys)));
  }
}

export interface Learned {
  fixes: { id: string; heard: string; means: string; status: "suggested" | "active" | "ignored"; seen: number }[];
  misses: { id: string; kind: "drug" | "test"; heard: string; seen: number }[];
  names: { id: string; kind: "drug" | "test"; heardKey: string; name: string }[];
  counts: { names: number; fixes: number };
}

/** Everything learned so far, for the Training page. */
export async function learnedSoFar(clinicId: string): Promise<Learned> {
  const [fixes, misses, names, [counts]] = await Promise.all([
    db
      .select({ id: speechFixes.id, heard: speechFixes.heard, means: speechFixes.means, status: speechFixes.status, seen: speechFixes.seen })
      .from(speechFixes)
      .where(and(eq(speechFixes.clinicId, clinicId), sql`${speechFixes.status} <> 'ignored'`))
      .orderBy(desc(speechFixes.updatedAt)),
    db
      .select({ id: heardMisses.id, kind: heardMisses.kind, heard: heardMisses.heard, seen: heardMisses.seen })
      .from(heardMisses)
      .where(and(eq(heardMisses.clinicId, clinicId), eq(heardMisses.ignored, false)))
      .orderBy(desc(heardMisses.seen), desc(heardMisses.lastSeen))
      .limit(30),
    db
      .select({ id: aliases.id, kind: aliases.kind, heardKey: aliases.heardKey, name: sql<string>`coalesce(${drugs.brandName}, ${labTests.code}, '')` })
      .from(aliases)
      .leftJoin(drugs, eq(drugs.id, aliases.drugId))
      .leftJoin(labTests, eq(labTests.id, aliases.testId))
      .where(eq(aliases.clinicId, clinicId))
      .orderBy(desc(aliases.createdAt))
      .limit(50),
    db
      .select({
        names: sql<number>`(select count(*)::int from ${aliases} where ${aliases.clinicId} = ${clinicId})`,
        fixes: sql<number>`(select count(*)::int from ${speechFixes} where ${speechFixes.clinicId} = ${clinicId} and ${speechFixes.status} = 'active')`,
      })
      .from(sql`(select 1) one`),
  ]);
  return { fixes, misses, names, counts };
}

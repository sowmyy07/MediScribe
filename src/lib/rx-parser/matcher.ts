// Finds which catalogue drug / test a heard name refers to.
// Order: 1) a saved correction (alias)  2) exact search key  3) fuzzy + sound-alike search in Postgres.
// Never invents a drug: if nothing is close enough it returns "not_found" and the doctor decides.

import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { toSearchKey } from "./normalize";

export type MatchConfidence = "exact" | "high" | "low" | "not_found";

export interface MatchCandidate {
  id: string;
  name: string;
  score: number; // 0..1
}

export interface MatchResult {
  heard: string;
  confidence: MatchConfidence;
  best?: MatchCandidate;
  candidates: MatchCandidate[]; // shown in the edit dropdown
}

const HIGH_SCORE = 0.6;

/**
 * Keys to try for a heard name. "a-z ns" is also tried as "a to z ns", and a lone "2" as "to"
 * (speech-to-text often writes "A to Z" as "2 Z").
 */
export function heardKeys(heard: string): string[] {
  const spokenRange = heard.replace(/\b([a-z])\s*-\s*([a-z])\b/g, "$1 to $2");
  const twoAsTo = heard.replace(/(^|\s)2(?=\s+[a-z])/g, "$1a to");
  return [...new Set([toSearchKey(heard), toSearchKey(spokenRange), toSearchKey(twoAsTo)])].filter(Boolean);
}

/**
 * Splits a run of test names spoken without commas ("cbc esr usg abdomen") using the catalogue:
 * longest known name first. Unknown words stay together as one item for the doctor to fix.
 */
// Plain English around test names ("do cbc test please"); only skipped when they are not part of a known name.
const TEST_FILLERS = new Set(
  "scan test tests and of for a an the do get done go send order check advise please kindly also then with to once today report reports level levels".split(" "),
);

export async function splitTestPhrase(clinicId: string, phrase: string): Promise<string[]> {
  const words = phrase.split(/\s+/).filter(Boolean);
  if (words.length < 2) return [phrase];
  const known = await db.execute<{ key: string }>(sql`
    select search_key as key from lab_tests where clinic_id is null or clinic_id = ${clinicId}
    union select heard_key from aliases where clinic_id = ${clinicId} and kind = 'test'`);
  const keys = new Set(known.rows.map((r) => r.key));
  if (keys.has(toSearchKey(phrase))) return [phrase];

  const out: string[] = [];
  let unknown: string[] = [];
  for (let i = 0; i < words.length; ) {
    let j = words.length;
    while (j > i && !keys.has(toSearchKey(words.slice(i, j).join(" ")))) j--;
    if (j === i) {
      if (!TEST_FILLERS.has(words[i])) unknown.push(words[i]);
      i++;
      continue;
    }
    if (unknown.length) out.push(unknown.join(" "));
    unknown = [];
    out.push(words.slice(i, j).join(" "));
    i = j;
  }
  if (unknown.length) out.push(unknown.join(" "));
  return out;
}

type Row = { id: string; name: string; score: number };

// Drizzle expands JS arrays into (a, b); pass a Postgres array literal instead. Keys are [a-z0-9] only.
const pgArray = (keys: string[]) => `{${keys.join(",")}}`;

const numbersIn = (s: string) => (s.match(/\d+/g) ?? []).join(" ");

function decide(heard: string, rows: Row[], exactKey: boolean): MatchResult {
  const candidates = rows.map((r) => ({ id: r.id, name: r.name, score: Number(r.score) }));
  const best = candidates[0];
  if (!best) return { heard, confidence: "not_found", candidates };
  let confidence: MatchConfidence = exactKey ? "exact" : best.score >= HIGH_SCORE ? "high" : "low";
  // Safety: a different strength (heard "Thyronorm 25", best match "Thyronorm 50") is never auto-selected.
  const heardNums = numbersIn(heard);
  if (confidence === "high" && heardNums && heardNums !== numbersIn(best.name)) confidence = "low";
  // No strength heard, and the catalogue has the same drug in more than one strength: let the doctor pick.
  const base = (s: string) => s.toLowerCase().replace(/[\d\s./]+/g, "");
  if (confidence === "high" && !heardNums && candidates.filter((c) => base(c.name) === base(best.name)).length > 1) {
    confidence = "low";
  }
  return { heard, confidence, best, candidates };
}

export async function matchDrug(clinicId: string, heard: string): Promise<MatchResult> {
  const keys = heardKeys(heard);

  const alias = await db.execute<Row>(sql`
    select d.id, d.brand_name as name, 1.0 as score
    from aliases a join drugs d on d.id = a.drug_id
    where a.clinic_id = ${clinicId} and a.kind = 'drug' and a.heard_key = any(${pgArray(keys)}::text[])
    limit 1`);
  if (alias.rows.length) return decide(heard, alias.rows, true);

  const rows = await db.execute<Row & { exact: boolean }>(sql`
    select id, brand_name as name, exact,
           greatest(sim, case when sounds then 0.65 else 0 end, case when part then 0.45 else 0 end) as score
    from (
      select id, brand_name,
             search_key = any(${pgArray(keys)}::text[]) as exact,
             (select max(similarity(search_key, k)) from unnest(${pgArray(keys)}::text[]) k) as sim,
             dmetaphone(brand_name) = dmetaphone(${heard}) and dmetaphone(${heard}) <> '' as sounds,
             -- "zns" inside "atozns": speech-to-text dropped the start of the name
             exists (select 1 from unnest(${pgArray(keys)}::text[]) k where length(k) >= 3 and strpos(search_key, k) > 0) as part
      from drugs
      where clinic_id is null or clinic_id = ${clinicId}
    ) d
    where exact or sim > 0.3 or sounds or part
    order by exact desc, score desc
    limit 5`);
  return decide(heard, rows.rows, Boolean(rows.rows[0]?.exact));
}

export async function matchTest(clinicId: string, heard: string): Promise<MatchResult> {
  // "scan usg abdomen" -> "usg abdomen"
  const cleaned = heard.replace(/^(?:scan|test|tests)\s+/, "");
  const keys = heardKeys(cleaned);

  const alias = await db.execute<Row>(sql`
    select t.id, t.code as name, 1.0 as score
    from aliases a join lab_tests t on t.id = a.test_id
    where a.clinic_id = ${clinicId} and a.kind = 'test' and a.heard_key = any(${pgArray(keys)}::text[])
    limit 1`);
  if (alias.rows.length) return decide(heard, alias.rows, true);

  const rows = await db.execute<Row & { exact: boolean }>(sql`
    select id, code as name, exact, sim as score
    from (
      select id, code,
             search_key = any(${pgArray(keys)}::text[]) as exact,
             greatest(
               (select max(similarity(search_key, k)) from unnest(${pgArray(keys)}::text[]) k),
               similarity(lower(coalesce(full_name, '')), ${cleaned})
             ) as sim
      from lab_tests
      where clinic_id is null or clinic_id = ${clinicId}
    ) t
    where exact or sim > 0.3
    order by exact desc, score desc
    limit 5`);
  return decide(heard, rows.rows, Boolean(rows.rows[0]?.exact));
}

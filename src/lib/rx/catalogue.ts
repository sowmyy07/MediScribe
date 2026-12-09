// Catalogue look-ups for the confirm screen: search boxes and speech-to-text vocabulary.
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import type { Option } from "./draft";

/** Prefix matches first ("dol" -> Dolo 650), then fuzzy matches. */
export async function searchDrugs(clinicId: string, q: string): Promise<Option[]> {
  const term = q.trim().toLowerCase();
  if (!term) return [];
  const res = await db.execute<{ id: string; name: string }>(sql`
    select id, brand_name as name from drugs
    where (clinic_id is null or clinic_id = ${clinicId})
      and (brand_name ilike ${term + "%"} or generic_name ilike ${"%" + term + "%"} or similarity(lower(brand_name), ${term}) > 0.25)
    order by (brand_name ilike ${term + "%"}) desc, similarity(lower(brand_name), ${term}) desc, brand_name
    limit 8`);
  return res.rows;
}

export async function searchTests(clinicId: string, q: string): Promise<Option[]> {
  const term = q.trim().toLowerCase();
  if (!term) return [];
  const res = await db.execute<{ id: string; name: string }>(sql`
    select id, code as name from lab_tests
    where (clinic_id is null or clinic_id = ${clinicId})
      and (code ilike ${term + "%"} or full_name ilike ${"%" + term + "%"} or similarity(lower(code), ${term}) > 0.25)
    order by (code ilike ${term + "%"}) desc, similarity(lower(code), ${term}) desc, code
    limit 8`);
  return res.rows;
}

/**
 * Words to bias speech-to-text towards: this clinic's most-prescribed drugs first,
 * then the rest of the catalogue, then test codes.
 */
/**
 * Names to prompt speech-to-text with (Deepgram "keyterms"), best first. A name ranks higher when the
 * doctor used it in the last 120 days, and higher still when it was misheard before (it has aliases).
 * Tests get their own share, so a large pharmacy list never pushes them out.
 */
export async function vocabulary(clinicId: string, limit: number): Promise<string[]> {
  const testShare = Math.round(limit * 0.25);
  const res = await db.execute<{ name: string }>(sql`
    with d as (
      select d.brand_name as name,
        (select count(*) from prescription_items pi join prescriptions p on p.id = pi.prescription_id
          where pi.drug_id = d.id and pi.clinic_id = ${clinicId} and p.created_at > now() - interval '120 days')
        + 3 * (select count(*) from aliases a where a.drug_id = d.id and a.clinic_id = ${clinicId}) as score
      from drugs d where d.clinic_id is null or d.clinic_id = ${clinicId}
    ),
    t as (
      select t.code as name,
        (select count(*) from prescription_tests pt join prescriptions p on p.id = pt.prescription_id
          where pt.test_id = t.id and pt.clinic_id = ${clinicId} and p.created_at > now() - interval '120 days')
        + 3 * (select count(*) from aliases a where a.test_id = t.id and a.clinic_id = ${clinicId}) as score
      from lab_tests t where t.clinic_id is null or t.clinic_id = ${clinicId}
    ),
    picked as (
      (select name, score, 1 as kind from t order by score desc, name limit ${testShare})
      union all
      (select name, score, 0 as kind from d order by score desc, name limit ${limit})
    )
    select name from picked order by kind desc, score desc, name limit ${limit}`);
  return res.rows.map((r) => r.name);
}

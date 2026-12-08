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
export async function vocabulary(clinicId: string, limit: number): Promise<string[]> {
  const res = await db.execute<{ name: string }>(sql`
    (select d.brand_name as name, count(pi.id) as uses, 0 as kind
       from drugs d left join prescription_items pi on pi.drug_id = d.id and pi.clinic_id = ${clinicId}
      where d.clinic_id is null or d.clinic_id = ${clinicId}
      group by d.id)
    union all
    (select code, 0, 1 from lab_tests where clinic_id is null or clinic_id = ${clinicId})
    order by kind, uses desc, name
    limit ${limit}`);
  return res.rows.map((r) => r.name);
}

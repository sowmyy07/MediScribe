// Short codes used in the printed prescription table, with their legend. Pure, shared and tested.

export const TYPE_CODES: Record<string, { code: string; label: string }> = {
  tab: { code: "TAB", label: "Tablet" },
  cap: { code: "CAP", label: "Capsule" },
  syrup: { code: "SYP", label: "Syrup" },
  inj: { code: "INJ", label: "Injection" },
  iv: { code: "IV", label: "Intravenous (drip)" },
  drops: { code: "DRP", label: "Drops" },
  inhaler: { code: "INH", label: "Inhaler" },
  oint: { code: "OINT", label: "Ointment" },
  cream: { code: "CRM", label: "Cream" },
  gel: { code: "GEL", label: "Gel" },
  lotion: { code: "LOT", label: "Lotion" },
  sachet: { code: "SAC", label: "Sachet" },
};

export const FOOD_CODES: Record<string, { code: string; label: string }> = {
  before_food: { code: "BF", label: "Before food" },
  after_food: { code: "AF", label: "After food" },
  empty_stomach: { code: "ES", label: "Empty stomach" },
  with_food: { code: "WF", label: "With food" },
};

export const FREQUENCY_LABELS: Record<string, string> = {
  SOS: "Only when needed",
  STAT: "Once, immediately",
  QID: "Four times a day",
  WEEKLY: "Once a week",
};

/**
 * Printed rows store "tab Dolo 650" (form + name). Splits it back so the form gets its own column;
 * falls back to the catalogue's form.
 */
export function splitType(drugText: string, catalogueForm?: string | null): { type: string; name: string } {
  const [first, ...rest] = drugText.trim().split(/\s+/);
  const key = first?.toLowerCase();
  if (key && TYPE_CODES[key] && rest.length) return { type: TYPE_CODES[key].code, name: rest.join(" ") };
  const fallback = catalogueForm ? TYPE_CODES[catalogueForm.toLowerCase()] : undefined;
  return { type: fallback?.code ?? (catalogueForm ?? "").toUpperCase(), name: drugText };
}

const slot = (v: string | number | null) => {
  const n = v === null || v === "" ? 0 : Number(v);
  return n === 0.5 ? "½" : n === 1.5 ? "1½" : String(n);
};

/** "1 – 0 – 1", or the frequency (SOS, STAT ...) when there is no morning-noon-night pattern. */
export function doseText(m: { morning: string | number | null; noon: string | number | null; night: string | number | null; frequency: string | null }) {
  const nums = [m.morning, m.noon, m.night].map((v) => (v === null || v === "" ? 0 : Number(v)));
  if (m.frequency && nums.every((n) => n === 0)) return m.frequency;
  return [m.morning, m.noon, m.night].map(slot).join(" – ");
}

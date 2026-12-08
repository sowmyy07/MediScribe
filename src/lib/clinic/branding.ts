// Per-hospital look: colour checks and helpers shared by settings, the app shell and the print.
export const DEFAULT_BRAND = "#0f766e";
export const BRAND_PRESETS = ["#0f766e", "#1d4ed8", "#7c3aed", "#be123c", "#b45309", "#15803d", "#0e7490", "#334155"];

export const isHex = (v: string) => /^#[0-9a-f]{6}$/i.test(v);

/** WCAG contrast of white text on this colour; buttons need at least 3:1 to stay readable. */
export function contrastWithWhite(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (lum + 0.05);
}

/** "Demo Clinic" -> "DC": shown when a hospital has no logo, and as patient avatars. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter((w) => /^[a-z0-9]/i.test(w));
  return ((words[0]?.[0] ?? "") + (words.length > 1 ? words[words.length - 1][0] : (words[0]?.[1] ?? ""))).toUpperCase();
}

export const MAX_LOGO_BYTES = 300 * 1024;
export const LOGO_DATA_URL = /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i;

/** The prefix of patient IDs: the hospital's own, else its initials ("Sri Chakra ..." -> "SH"). */
export function patientPrefix(clinic: { name: string; patientIdPrefix: string | null }): string {
  return (clinic.patientIdPrefix?.trim() || initials(clinic.name) || "P").toUpperCase();
}

/** 42 -> "SC-0042". */
export function patientCode(prefix: string, patientNo: number): string {
  return `${prefix}-${String(patientNo).padStart(4, "0")}`;
}

/** "SC-0042", "sc 42", "#42", "0042" -> 42 (for search); null when it is not an ID. */
export function parsePatientCode(q: string, prefix: string): number | null {
  const m = q.trim().match(new RegExp(`^(?:${prefix.replace(/[^A-Za-z0-9]/g, "")}\\s*-?\\s*|#)?0*(\\d{1,6})$`, "i"));
  if (!m) return null;
  // A bare long number is a phone number, not an ID.
  if (!/^(?:#|[a-z])/i.test(q.trim()) && m[1].length > 5) return null;
  return Number(m[1]);
}

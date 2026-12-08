// Date wording used across screens.
export function timeAgo(iso: string | Date | null, now = Date.now()): string {
  if (!iso) return "";
  const days = Math.floor((now - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days} days ago`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months} month${months > 1 ? "s" : ""} ago`;
  return `${Math.round(months / 12)} yr ago`;
}

export const patientMeta = (p: { ageYears: number | null; sex: string | null; phone?: string | null }) =>
  [p.ageYears !== null && `${p.ageYears} yrs`, { M: "Male", F: "Female", O: "Other" }[p.sex ?? ""], p.phone].filter(Boolean).join(" · ");

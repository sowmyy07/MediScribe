// Vitals shown as small chips; values outside the usual range are red (high) or amber (low).
import { type Flag, type VitalValues, vitalsSummary } from "@/lib/vitals/ranges";

const tone: Record<Exclude<Flag, null> | "ok", string> = {
  ok: "bg-white text-slate-700 ring-slate-200",
  high: "bg-red-50 text-red-700 ring-red-200",
  low: "bg-amber-50 text-amber-800 ring-amber-200",
};

export function VitalsChips({ values, ageYears, size = "md" }: { values: VitalValues; ageYears?: number | null; size?: "sm" | "md" }) {
  const items = vitalsSummary(values, ageYears);
  if (!items.length) return null;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((x) => (
        <li
          key={x.label}
          className={`rounded-lg ring-1 ring-inset ${tone[x.flag ?? "ok"]} ${size === "sm" ? "px-1.5 py-0.5 text-[11px]" : "px-2.5 py-1 text-sm"}`}
          title={x.flag ? `${x.flag === "high" ? "Above" : "Below"} the usual range` : undefined}
        >
          <span className="text-slate-500">{x.label}</span> <span className="font-semibold">{x.value}</span>
          {x.flag && <span className="ml-0.5">{x.flag === "high" ? "↑" : "↓"}</span>}
        </li>
      ))}
    </ul>
  );
}

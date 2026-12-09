"use client";
// Vitals entry, built for quick typing at the front desk: big boxes, units shown, BMI and
// out-of-range warnings as you type. Saving puts the patient on the doctor's waiting list.
import Link from "@/components/ui/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { saveVitals, type VitalsState } from "@/app/actions";
import { Icon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/loading";
import { btnPrimary, btnSecondary, Card, CardHeader, input } from "@/components/ui/ui";
import { bmi, bmiFlag, type Flag, flagFor, VITALS, type VitalKey, type VitalValues } from "@/lib/vitals/ranges";

type Values = Record<VitalKey, string>;
const KEYS = Object.keys(VITALS) as VitalKey[];
const NURSE_KEY = "rx.vitals.recordedBy"; // remembered on this computer only

function FlagNote({ flag }: { flag: Flag }) {
  if (!flag) return null;
  return (
    <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${flag === "high" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"}`}>
      {flag === "high" ? "High ↑" : "Low ↓"}
    </span>
  );
}

export function VitalsForm({
  patientId,
  ageYears,
  initial,
  inQueue,
  back,
}: {
  patientId: string;
  ageYears: number | null;
  initial: (VitalValues & { recordedBy: string | null; notes: string | null }) | null;
  inQueue: boolean;
  back?: "patient";
}) {
  const [state, action, pending] = useActionState<VitalsState, FormData>(saveVitals, undefined);
  const [v, setV] = useState<Values>(() => Object.fromEntries(KEYS.map((k) => [k, initial?.[k] == null ? "" : String(initial[k])])) as Values);
  const byRef = useRef<HTMLInputElement>(null);
  const [notes, setNotes] = useState(initial?.notes ?? "");

  // Fill in the nurse's name from the last time, if this is a new entry.
  useEffect(() => {
    if (initial?.recordedBy || !byRef.current) return;
    try {
      const saved = localStorage.getItem(NURSE_KEY);
      if (saved) byRef.current.value = saved;
    } catch {
      /* storage blocked: just leave it empty */
    }
  }, [initial?.recordedBy]);

  const n = (k: VitalKey) => (v[k] === "" ? null : Number(v[k]));
  const flag = (k: VitalKey) => flagFor(k, n(k), ageYears);
  const bodyMass = bmi(n("heightCm"), n("weightKg"));

  /** One labelled box with its unit and a live high / low note. Empty shows "—", never an example number, so it cannot look measured. */
  const field = (k: VitalKey, opts: { placeholder?: string; width?: string; hideLabel?: boolean } = {}) => {
    const d = VITALS[k];
    return (
      <div>
        {!opts.hideLabel && (
          <label htmlFor={`v-${k}`} className="mb-1 flex items-center justify-between gap-2 text-sm font-medium text-slate-700">
            {d.label} <FlagNote flag={flag(k)} />
          </label>
        )}
        <div className="relative">
          <input
            id={`v-${k}`}
            name={k}
            value={v[k]}
            onChange={(e) => setV((x) => ({ ...x, [k]: e.target.value.replace(d.decimals ? /[^0-9.]/g : /\D/g, "") }))}
            inputMode={d.decimals ? "decimal" : "numeric"}
            placeholder="—"
            aria-label={opts.hideLabel ? d.label : undefined}
            className={`${input} ${opts.width ?? "w-full"} py-2.5 pr-14 text-lg font-semibold tabular-nums ${
              flag(k) === "high" ? "border-red-300 bg-red-50/50" : flag(k) === "low" ? "border-amber-300 bg-amber-50/50" : ""
            }`}
          />
          <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-slate-400">{d.unit}</span>
        </div>
      </div>
    );
  };

  const bpFlag = [flag("bpSystolic"), flag("bpDiastolic")].includes("high") ? "high" : [flag("bpSystolic"), flag("bpDiastolic")].includes("low") ? "low" : null;

  return (
    <form
      action={action}
      onSubmit={() => {
        try {
          const name = byRef.current?.value.trim();
          if (name) localStorage.setItem(NURSE_KEY, name);
        } catch {
          /* ignore */
        }
      }}
      className="space-y-5"
    >
      <input type="hidden" name="patientId" value={patientId} />
      {back && <input type="hidden" name="back" value={back} />}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader icon="activity" title="Temperature, pulse & oxygen" />
          <div className="grid grid-cols-2 gap-4 p-5">
            {field("temperatureF", { placeholder: "98.6" })}
            {field("pulse", { placeholder: "72" })}
            {field("spo2", { placeholder: "98" })}
            {field("respRate", { placeholder: "16" })}
          </div>
        </Card>

        <Card>
          <CardHeader icon="activity" title="Blood pressure & sugar" />
          <div className="space-y-4 p-5">
            <div>
              <p className="mb-1 flex items-center justify-between gap-2 text-sm font-medium text-slate-700">
                Blood pressure <FlagNote flag={bpFlag} />
              </p>
              <div className="flex items-center gap-2">
                {field("bpSystolic", { placeholder: "120", hideLabel: true })}
                <span className="text-2xl text-slate-300">/</span>
                {field("bpDiastolic", { placeholder: "80", hideLabel: true })}
              </div>
            </div>
            {field("sugarMgDl", { placeholder: "110" })}
          </div>
        </Card>

        <Card>
          <CardHeader icon="users" title="Height & weight" />
          <div className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-3">
            {field("heightCm", { placeholder: "165" })}
            {field("weightKg", { placeholder: "62" })}
            <div className="col-span-2 sm:col-span-1">
              <p className="mb-1 flex items-center justify-between gap-2 text-sm font-medium text-slate-700">
                BMI <FlagNote flag={bmiFlag(bodyMass, ageYears)} />
              </p>
              <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-lg font-semibold text-slate-700 tabular-nums">{bodyMass ?? "—"}</p>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader icon="edit" title="Notes for the doctor" />
          <div className="space-y-4 p-5">
            <textarea
              name="notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              placeholder="e.g. Fever and cough for 3 days"
              aria-label="Notes for the doctor"
              className={`${input} w-full`}
            />
            <div>
              <label htmlFor="v-by" className="mb-1 block text-sm font-medium text-slate-700">
                Taken by <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <input ref={byRef} id="v-by" name="recordedBy" defaultValue={initial?.recordedBy ?? ""} placeholder="Nurse's name" className={`${input} w-full sm:w-64`} />
            </div>
          </div>
        </Card>
      </div>

      <div className="sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-lg backdrop-blur">
        <p className="text-sm text-slate-500">{state?.error ? <span className="text-red-700">{state.error}</span> : "Fill what you measured; leave the rest empty."}</p>
        <div className="flex gap-2">
          <Link href={back ? `/patients/${patientId}` : "/vitals"} className={btnSecondary}>
            Cancel
          </Link>
          <button disabled={pending} className={`${btnPrimary} px-6 py-2.5 text-base`}>
            {pending ? <Spinner className="size-5" /> : <Icon name="check" className="size-5" />} {pending ? "Saving…" : inQueue || back ? "Save vitals" : "Save vitals & add to queue"}
          </button>
        </div>
      </div>
    </form>
  );
}

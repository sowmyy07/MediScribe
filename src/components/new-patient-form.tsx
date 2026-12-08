"use client";
// Quick add: name, age, sex, phone. Enter saves and opens the patient.
import { useActionState } from "react";
import { createPatient } from "@/app/actions";
import { Spinner } from "@/components/ui/loading";
import { btnPrimary, input } from "@/components/ui/ui";

const label = "mb-1 block text-xs font-medium text-slate-600";

/** next="vitals": the nurse's screen, which goes on to the vitals form instead of the prescription. */
export function NewPatientForm({ next }: { next?: "vitals" }) {
  const [state, action, pending] = useActionState(createPatient, undefined);
  return (
    <form action={action} className="space-y-4">
      {next && <input type="hidden" name="next" value={next} />}
      <div>
        <label htmlFor="np-name" className={label}>
          Full name
        </label>
        <input id="np-name" name="name" required autoComplete="off" className={`${input} w-full`} />
      </div>
      <div className="grid grid-cols-[5rem_1fr] gap-3">
        <div>
          <label htmlFor="np-age" className={label}>
            Age
          </label>
          <input id="np-age" name="age" inputMode="numeric" className={`${input} w-full`} />
        </div>
        <fieldset>
          <legend className={label}>Sex</legend>
          <div className="grid grid-cols-3 overflow-hidden rounded-lg border border-slate-300 text-sm">
            {[
              ["M", "Male"],
              ["F", "Female"],
              ["O", "Other"],
            ].map(([v, l]) => (
              <label key={v} className="cursor-pointer border-r border-slate-300 last:border-r-0 has-checked:bg-brand-soft has-checked:font-medium has-checked:text-brand">
                <input type="radio" name="sex" value={v} className="sr-only" />
                <span className="block py-2 text-center">{l}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <div>
        <label htmlFor="np-phone" className={label}>
          Phone <span className="font-normal text-slate-400">(optional)</span>
        </label>
        <input id="np-phone" name="phone" inputMode="tel" className={`${input} w-full`} />
      </div>
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button disabled={pending} className={`${btnPrimary} w-full py-2.5`}>
        {pending && <Spinner />}
        {pending ? "Saving…" : next === "vitals" ? "Add patient & enter vitals" : "Add patient & start prescription"}
      </button>
    </form>
  );
}

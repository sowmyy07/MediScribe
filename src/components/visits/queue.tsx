// Today's queue for the doctor (call in, no-show) and the front desk (add/edit vitals, no-show).
// Sections: with the doctor, waiting (token order), seen, no-show. Updates live.
import Link from "@/components/ui/link";
import { backToQueue, callIn, markNoShow } from "@/app/actions";
import { PatientIdBadge, TokenBadge } from "@/components/ui/badges";
import { Icon } from "@/components/ui/icons";
import { SubmitButton } from "@/components/ui/submit-button";
import { btnGhost, btnPrimary, Card, CardHeader } from "@/components/ui/ui";
import { VitalsChips } from "@/components/vitals/vitals-chips";
import { patientCode, patientPrefix } from "@/lib/clinic/branding";
import { getCurrentContext } from "@/lib/current-clinic";
import { patientMeta } from "@/lib/format";
import { type QueueEntry, queueToday } from "@/lib/visits";
import { vitalsSummary } from "@/lib/vitals/ranges";

type Who = "doctor" | "nurse";

export async function Queue({ for: who, highlight }: { for: Who; highlight?: string }) {
  const { clinic } = await getCurrentContext();
  const all = await queueToday(clinic.id, clinic.timezone);
  const prefix = patientPrefix(clinic);
  const time = (d: Date | null) => (d ? d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: clinic.timezone }) : "");
  const of = (s: QueueEntry["visit"]["status"]) => all.filter((e) => e.visit.status === s);
  const withDoctor = of("with_doctor");
  const waiting = of("waiting");
  const done = of("done");
  const noShow = of("no_show");

  const row = (e: QueueEntry) => {
    const { visit: v, patient: p } = e;
    const hasVitals = e.vitals && vitalsSummary(e.vitals).length > 0;
    return (
      <li key={v.id} className={`flex items-start gap-3 px-5 py-3 ${highlight === p.id ? "bg-brand-soft" : ""}`}>
        <TokenBadge token={v.tokenNo} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Link href={who === "doctor" ? `/patients/${p.id}` : `/vitals/${p.id}`} className="truncate font-medium text-slate-900 hover:underline">
              {p.name}
            </Link>
            <PatientIdBadge code={patientCode(prefix, p.patientNo)} />
            <span className="text-xs text-slate-500">
              {v.status === "with_doctor" ? `with doctor since ${time(v.calledAt)}` : `arrived ${time(v.arrivedAt)}`}
            </span>
          </div>
          <p className="text-sm text-slate-500">{patientMeta(p) || "No details"}</p>
          {e.vitals?.notes && <p className="mt-1 text-sm text-slate-700">“{e.vitals.notes}”</p>}
          <div className="mt-2">
            {hasVitals ? (
              <VitalsChips values={e.vitals!} ageYears={p.ageYears} size="sm" />
            ) : (
              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">No vitals yet</span>
            )}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center">
          {who === "doctor" && v.status === "waiting" && (
            <form action={callIn.bind(null, v.id, p.id)}>
              <SubmitButton className={`${btnPrimary} px-3 py-1.5 text-xs`} pendingText="Calling…">
                <Icon name="chevronRight" className="size-3.5" /> Call in
              </SubmitButton>
            </form>
          )}
          {who === "doctor" && v.status === "with_doctor" && (
            <Link href={`/patients/${p.id}`} className={`${btnPrimary} px-3 py-1.5 text-xs`}>
              Open
            </Link>
          )}
          {who === "nurse" && (
            <Link href={`/vitals/${p.id}`} className={`${btnGhost} py-1 text-xs text-brand`}>
              <Icon name={hasVitals ? "edit" : "plus"} className="size-3.5" /> {hasVitals ? "Edit vitals" : "Add vitals"}
            </Link>
          )}
          <form action={markNoShow.bind(null, v.id)}>
            <SubmitButton className={`${btnGhost} py-1 text-xs text-slate-500`}>No-show</SubmitButton>
          </form>
        </div>
      </li>
    );
  };

  return (
    <Card>
      <CardHeader
        icon="clock"
        title="Today's queue"
        hint={all.length ? `${waiting.length} waiting · ${done.length} seen` : undefined}
      />
      {waiting.length + withDoctor.length === 0 && (
        <p className="px-5 py-8 text-center text-sm text-slate-500">
          {all.length ? "Nobody waiting right now." : who === "nurse" ? "Nobody yet. Find or add a patient to give a token." : "Nobody yet. Patients appear here as soon as the front desk adds them."}
        </p>
      )}
      {withDoctor.length > 0 && (
        <section>
          <h3 className="bg-brand-soft px-5 py-1.5 text-[11px] font-semibold tracking-wider text-brand uppercase">With the doctor</h3>
          <ul className="divide-y divide-slate-100">{withDoctor.map(row)}</ul>
        </section>
      )}
      {waiting.length > 0 && (
        <section>
          <h3 className="bg-slate-50 px-5 py-1.5 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">Waiting · {waiting.length}</h3>
          <ul className="divide-y divide-slate-100">{waiting.map(row)}</ul>
        </section>
      )}
      {done.length > 0 && (
        <details className="border-t border-slate-100">
          <summary className="cursor-pointer px-5 py-2.5 text-sm font-medium text-emerald-800">Seen today · {done.length}</summary>
          <ul className="divide-y divide-slate-100 pb-1">
            {done.map(({ visit: v, patient: p }) => (
              <li key={v.id} className="flex items-center gap-3 px-5 py-2 text-sm">
                <span className="w-8 text-right font-semibold text-slate-400 tabular-nums">{v.tokenNo}</span>
                <Link href={`/patients/${p.id}`} className="min-w-0 flex-1 truncate text-slate-800 hover:underline">
                  {p.name}
                </Link>
                <span className="text-xs text-slate-500">{time(v.completedAt)}</span>
                {v.prescriptionId && (
                  <Link href={`/prescriptions/${v.prescriptionId}/print`} className={`${btnGhost} py-0.5 text-xs`} title="Print again">
                    <Icon name="printer" className="size-3.5" />
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      {noShow.length > 0 && (
        <details className="border-t border-slate-100">
          <summary className="cursor-pointer px-5 py-2.5 text-sm font-medium text-amber-800">No-show · {noShow.length}</summary>
          <ul className="divide-y divide-slate-100 pb-1">
            {noShow.map(({ visit: v, patient: p }) => (
              <li key={v.id} className="flex items-center gap-3 px-5 py-2 text-sm">
                <span className="w-8 text-right font-semibold text-slate-400 tabular-nums">{v.tokenNo}</span>
                <span className="min-w-0 flex-1 truncate text-slate-800">{p.name}</span>
                <form action={backToQueue.bind(null, v.id)}>
                  <SubmitButton className={`${btnGhost} py-0.5 text-xs text-brand`}>Back to queue</SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  );
}

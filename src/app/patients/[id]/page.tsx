// Patient screen: who the patient is, their previous visits, and the new prescription.
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PrescriptionEditor } from "@/components/rx/prescription-editor";
import { Icon } from "@/components/ui/icons";
import { PageLoading } from "@/components/ui/loading";
import { PatientIdBadge, TokenBadge } from "@/components/ui/badges";
import { SubmitButton } from "@/components/ui/submit-button";
import { Avatar, btnPrimary, btnSecondary, Card } from "@/components/ui/ui";
import { backToQueue, callIn, markNoShow, markSeen } from "@/app/actions";
import { patientCode, patientPrefix } from "@/lib/clinic/branding";
import { VitalsChips } from "@/components/vitals/vitals-chips";
import { getCurrentContext } from "@/lib/current-clinic";
import { patientMeta, timeAgo } from "@/lib/format";
import { getPatient, patientHistory } from "@/lib/patients";
import { vitalsSummary } from "@/lib/vitals/ranges";
import { latestVisitToday, type VisitStatus, visitHistory } from "@/lib/visits";
import { vitalsForVisit } from "@/lib/vitals/store";

export default function PatientPage({ params }: PageProps<"/patients/[id]">) {
  return (
    <Suspense fallback={<PageLoading label="Loading patient…" cards={3} />}>
      <PatientScreen params={params} />
    </Suspense>
  );
}

async function PatientScreen({ params }: { params: PageProps<"/patients/[id]">["params"] }) {
  const { id } = await params;
  const { clinic } = await getCurrentContext();
  const patient = await getPatient(clinic.id, id);
  if (!patient) notFound();
  const [history, today] = await Promise.all([patientHistory(clinic.id, patient.id), latestVisitToday(clinic.id, patient.id, clinic.timezone)]);
  const open = today && (today.status === "waiting" || today.status === "with_doctor") ? today : null;
  const [vitals, seen] = await Promise.all([
    today && today.status !== "no_show" ? vitalsForVisit(today.id) : null,
    visitHistory(clinic.id, patient.id, today?.status === "done" ? today.prescriptionId : null),
  ]);
  const time = vitals?.createdAt.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: clinic.timezone });
  const lastSeen = seen.lastSeen?.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: clinic.timezone });

  return (
    <div className="space-y-5">
      <Link href="/" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <Icon name="chevronLeft" /> Patients
      </Link>
      {/* Who this is, at a glance: token, name, patient ID, first or repeat visit, where they are in the queue */}
      <Card className="flex flex-wrap items-center gap-x-5 gap-y-4 px-5 py-4">
        {today ? <TokenBadge token={today.tokenNo} size="lg" /> : <Avatar name={patient.name} size="lg" />}
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="truncate text-2xl font-semibold tracking-tight text-slate-900">{patient.name}</h1>
            <PatientIdBadge code={patientCode(patientPrefix(clinic), patient.patientNo)} size="lg" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <VisitBadge previous={seen.previous} lastSeen={lastSeen} ago={seen.lastSeen ? timeAgo(seen.lastSeen) : ""} />
            <span className="text-sm text-slate-500">{patientMeta(patient) || "No details"}</span>
          </div>
        </div>
        {today && (
          <div className="flex flex-wrap items-center gap-2">
            {today.status === "done" ? (
              <SeenTick at={today.completedAt?.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: clinic.timezone })} />
            ) : (
              <StatusChip status={today.status} />
            )}
            {today.status === "waiting" && (
              <form action={callIn.bind(null, today.id)}>
                <SubmitButton className={`${btnPrimary} px-3 py-1.5 text-xs`}>Call in</SubmitButton>
              </form>
            )}
            {today.status === "with_doctor" && (
              <form action={backToQueue.bind(null, today.id)}>
                <SubmitButton className={`${btnSecondary} py-1.5 text-xs`}>Back to queue</SubmitButton>
              </form>
            )}
            {open && (
              <form action={markNoShow.bind(null, today.id)}>
                <SubmitButton className={`${btnSecondary} py-1.5 text-xs`}>No-show</SubmitButton>
              </form>
            )}
            {open && (
              <form action={markSeen.bind(null, today.id)}>
                <SubmitButton
                  pendingText="Marking…"
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-70"
                >
                  <span className="flex size-5 items-center justify-center rounded-full bg-white text-emerald-600">
                    <Icon name="check" className="size-3.5" />
                  </span>
                  Mark as seen
                </SubmitButton>
              </form>
            )}
          </div>
        )}
      </Card>
      {/* Today's vitals from the nurse (they print on the prescription and are kept with this visit) */}
      <Card className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
        <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <span className="flex size-7 items-center justify-center rounded-lg bg-brand-soft text-brand">
            <Icon name="activity" />
          </span>
          Vitals
        </span>
        {vitals ? (
          <div className="min-w-0 flex-1 space-y-1.5">
            {vitalsSummary(vitals).length > 0 ? (
              <VitalsChips values={vitals} ageYears={patient.ageYears} />
            ) : (
              <p className="text-sm text-slate-500">Token given, no vitals measured.</p>
            )}
            <p className="text-xs text-slate-500">
              Taken at {time}
              {vitals.recordedBy && ` by ${vitals.recordedBy}`}
              {vitals.notes && (
                <>
                  {" · "}
                  <span className="text-sm text-slate-700">“{vitals.notes}”</span>
                </>
              )}
            </p>
          </div>
        ) : (
          <p className="min-w-0 flex-1 text-sm text-slate-500">Not taken today.</p>
        )}
        {/* A completed visit's vitals stay as they were */}
        {today?.status !== "done" && (
          <Link href={`/vitals/${patient.id}?back=patient`} className={`${btnSecondary} py-1.5`}>
            <Icon name={vitals ? "edit" : "plus"} /> {vitals ? "Edit" : "Add vitals"}
          </Link>
        )}
      </Card>

      <PrescriptionEditor patientId={patient.id} history={history} />
    </div>
  );
}

const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};

/** First visit, or "4th visit · last seen 12 Oct 2026 (2 months ago)": hard to miss. */
function VisitBadge({ previous, lastSeen, ago }: { previous: number; lastSeen?: string; ago: string }) {
  if (previous === 0) {
    return <span className="rounded-lg bg-emerald-600 px-2.5 py-1 text-sm font-semibold text-white shadow-sm">★ First visit</span>;
  }
  return (
    <span className="rounded-lg bg-amber-100 px-2.5 py-1 text-sm text-amber-900 ring-1 ring-amber-300 ring-inset">
      <b>{ordinal(previous + 1)} visit</b>
      {lastSeen && (
        <>
          {" "}
          · last seen {lastSeen} <span className="text-amber-700">({ago.toLowerCase()})</span>
        </>
      )}
    </span>
  );
}

const STATUS: Record<VisitStatus, [string, string]> = {
  waiting: ["Waiting", "bg-amber-50 text-amber-800 ring-amber-200"],
  with_doctor: ["With doctor", "bg-brand-soft text-brand ring-brand-line"],
  done: ["Seen today", "bg-emerald-50 text-emerald-800 ring-emerald-200"],
  no_show: ["No-show", "bg-slate-100 text-slate-600 ring-slate-200"],
};

/** Big green tick once the visit is complete: hard to miss. */
function SeenTick({ at }: { at?: string }) {
  return (
    <span className="inline-flex items-center gap-2.5 rounded-xl bg-emerald-600 py-1.5 pr-4 pl-1.5 text-white shadow-sm">
      <span className="flex size-8 items-center justify-center rounded-full bg-white text-emerald-600">
        <Icon name="check" className="size-5" />
      </span>
      <span className="leading-tight">
        <b className="block text-sm">Visit completed</b>
        {at && <span className="text-xs text-emerald-100">Seen at {at}</span>}
      </span>
    </span>
  );
}

function StatusChip({ status }: { status: VisitStatus }) {
  const [label, cls] = STATUS[status];
  return <span className={`rounded-full px-3 py-1 text-sm font-medium ring-1 ring-inset ${cls}`}>{label}</span>;
}

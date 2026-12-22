// Patient screen: who the patient is, their previous visits, and the new prescription.
import Link from "@/components/ui/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { PrescriptionEditor } from "@/components/rx/prescription-editor";
import { Icon } from "@/components/ui/icons";
import { PageLoading } from "@/components/ui/loading";
import { PatientIdBadge, TokenBadge } from "@/components/ui/badges";
import { Avatar, btnSecondary, Card } from "@/components/ui/ui";
import { patientCode, patientPrefix } from "@/lib/clinic/branding";
import { VisitControls } from "@/components/visits/visit-controls";
import { VitalsChips } from "@/components/vitals/vitals-chips";
import { getCurrentContext } from "@/lib/current-clinic";
import { patientMeta, timeAgo } from "@/lib/format";
import { getPatient, patientHistory } from "@/lib/patients";
import { vitalsSummary } from "@/lib/vitals/ranges";
import { latestVisitToday, visitHistory } from "@/lib/visits";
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
  const { clinic, me } = await getCurrentContext();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  // The prescription screen is for doctors; front desk works on the patient's vitals page.
  if (!me.canPrescribe) redirect(`/vitals/${id}`);
  // Everything that needs only the patient's id is read at once.
  const [patient, history, today] = await Promise.all([getPatient(clinic.id, id), patientHistory(clinic.id, id), latestVisitToday(clinic.id, id, clinic.timezone)]);
  if (!patient) notFound();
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
          <VisitControls
            key={`${today.id}:${today.status}`}
            visitId={today.id}
            patientId={patient.id}
            status={today.status}
            seenAt={today.completedAt?.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: clinic.timezone })}
          />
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

// Patient screen: who the patient is, their previous visits, and the new prescription.
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PrescriptionEditor } from "@/components/rx/prescription-editor";
import { Icon } from "@/components/ui/icons";
import { PageLoading } from "@/components/ui/loading";
import { PatientIdBadge, TokenBadge } from "@/components/ui/badges";
import { Avatar, btnSecondary, Card } from "@/components/ui/ui";
import { patientCode, patientPrefix } from "@/lib/clinic/branding";
import { VitalsChips } from "@/components/vitals/vitals-chips";
import { getCurrentContext } from "@/lib/current-clinic";
import { patientMeta, timeAgo } from "@/lib/format";
import { getPatient, patientHistory } from "@/lib/patients";
import { vitalsSummary } from "@/lib/vitals/ranges";
import { openVitals } from "@/lib/vitals/store";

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
  const [history, vitals] = await Promise.all([patientHistory(clinic.id, patient.id), openVitals(clinic.id, patient.id, clinic.timezone)]);
  const time = vitals?.createdAt.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: clinic.timezone });

  return (
    <div className="space-y-5">
      <Link href="/" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <Icon name="chevronLeft" /> Patients
      </Link>
      <div className="flex flex-wrap items-center gap-4">
        {vitals ? <TokenBadge token={vitals.tokenNo} size="lg" /> : <Avatar name={patient.name} size="lg" />}
        <div className="min-w-0 flex-1">
          <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xl font-semibold tracking-tight text-slate-900">
            <span className="truncate">{patient.name}</span>
            <PatientIdBadge code={patientCode(patientPrefix(clinic), patient.patientNo)} />
          </h1>
          <p className="text-sm text-slate-500">{patientMeta(patient) || "No details"}</p>
        </div>
        <div className="flex gap-2 text-sm">
          <span className="rounded-full bg-white px-3 py-1 text-slate-600 ring-1 ring-slate-200">
            {history.length ? `${history.length} previous visit${history.length > 1 ? "s" : ""}` : "First visit"}
          </span>
          {history[0] && <span className="rounded-full bg-white px-3 py-1 text-slate-600 ring-1 ring-slate-200">Last: {timeAgo(history[0].createdAt)}</span>}
        </div>
      </div>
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
        <Link href={`/vitals/${patient.id}?back=patient`} className={`${btnSecondary} py-1.5`}>
          <Icon name={vitals ? "edit" : "plus"} /> {vitals ? "Edit" : "Add vitals"}
        </Link>
      </Card>

      <PrescriptionEditor patientId={patient.id} history={history} />
    </div>
  );
}

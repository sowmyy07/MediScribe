// Front desk: the nurse finds (or adds) the patient, enters vitals, and the patient joins the doctor's waiting list.
import { Suspense } from "react";
import { NewPatientForm } from "@/components/new-patient-form";
import { ListSkeleton, PatientList } from "@/components/patients/patient-list";
import { PatientIdBadge, TokenBadge } from "@/components/ui/badges";
import { Icon } from "@/components/ui/icons";
import { LoadingPanel } from "@/components/ui/loading";
import { Card, CardHeader, input, PageTitle } from "@/components/ui/ui";
import { Queue } from "@/components/visits/queue";
import { getCurrentContext } from "@/lib/current-clinic";
import { patientCode, patientPrefix } from "@/lib/clinic/branding";
import { getPatient } from "@/lib/patients";
import { latestVisitToday } from "@/lib/visits";

export default function VitalsPage({ searchParams }: PageProps<"/vitals">) {
  return (
    <div>
      <PageTitle title="Front desk" subtitle="Find or add the patient and give a token. Vitals are optional: add them now or later." />
      <Suspense fallback={null}>
        <SavedBanner searchParams={searchParams} />
      </Suspense>
      {/* Find or add on top (search first, as most patients are returning), today's queue full width below. */}
      <div className="space-y-6">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <Card>
            <CardHeader icon="search" title="Find the patient" />
            <div className="p-4 sm:p-5">
              <form className="relative">
                <Icon name="search" className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-slate-400" />
                <input name="q" type="search" placeholder="Patient ID, phone or name" autoFocus autoComplete="off" aria-label="Search patients" className={`${input} w-full py-3 pl-11 text-base`} />
              </form>
            </div>
            <div className="max-h-[26rem] overflow-y-auto">
              <Suspense fallback={<ListSkeleton />}>
                <PatientList searchParams={searchParams} base="/vitals" />
              </Suspense>
            </div>
          </Card>
          <Card className="h-fit">
            <CardHeader icon="plus" title="New patient" />
            <div className="p-5">
              <NewPatientForm next="vitals" />
            </div>
          </Card>
        </div>
        <Suspense fallback={<LoadingPanel label="Loading today's queue…" />}>
          <WaitingListFor searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}

async function WaitingListFor({ searchParams }: { searchParams: PageProps<"/vitals">["searchParams"] }) {
  const { saved } = await searchParams;
  return <Queue for="nurse" highlight={typeof saved === "string" ? saved : undefined} />;
}

async function SavedBanner({ searchParams }: { searchParams: PageProps<"/vitals">["searchParams"] }) {
  const { saved } = await searchParams;
  if (typeof saved !== "string") return null;
  const { clinic } = await getCurrentContext();
  const patient = await getPatient(clinic.id, saved);
  if (!patient) return null;
  const open = await latestVisitToday(clinic.id, patient.id, clinic.timezone);
  return (
    <div className="mb-5 flex items-center gap-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-900" role="status">
      {open && <TokenBadge token={open.tokenNo} size="lg" />}
      <div className="text-sm">
        <p className="flex items-center gap-1.5 font-semibold">
          <Icon name="check" className="size-4" /> Saved for {patient.name} <PatientIdBadge code={patientCode(patientPrefix(clinic), patient.patientNo)} />
        </p>
        <p className="mt-0.5">{open ? <>Tell the patient: <b>token {open.tokenNo}</b>. They are on the doctor&apos;s waiting list.</> : "They are on the doctor's waiting list."}</p>
      </div>
    </div>
  );
}

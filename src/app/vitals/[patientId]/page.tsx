// The vitals form for one patient. Opens today's waiting vitals for correction if there are any.
import Link from "@/components/ui/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Icon } from "@/components/ui/icons";
import { PageLoading } from "@/components/ui/loading";
import { PatientIdBadge, TokenBadge } from "@/components/ui/badges";
import { SubmitButton } from "@/components/ui/submit-button";
import { Avatar, btnPrimary } from "@/components/ui/ui";
import { patientCode, patientPrefix } from "@/lib/clinic/branding";
import { VitalsForm } from "@/components/vitals/vitals-form";
import { addToQueue } from "@/app/actions";
import { getCurrentContext } from "@/lib/current-clinic";
import { patientMeta } from "@/lib/format";
import { getPatient } from "@/lib/patients";
import { openVisit } from "@/lib/visits";
import { vitalsForVisit } from "@/lib/vitals/store";

export default function PatientVitalsPage(props: PageProps<"/vitals/[patientId]">) {
  return (
    <Suspense fallback={<PageLoading label="Loading vitals…" cards={2} />}>
      <Screen {...props} />
    </Suspense>
  );
}

async function Screen({ params, searchParams }: PageProps<"/vitals/[patientId]">) {
  const [{ patientId }, { back }] = await Promise.all([params, searchParams]);
  const { clinic } = await getCurrentContext();
  const patient = await getPatient(clinic.id, patientId);
  if (!patient) notFound();
  const visit = await openVisit(clinic.id, patient.id, clinic.timezone);
  const open = visit ? await vitalsForVisit(visit.id) : null;
  const fromDoctor = back === "patient";

  return (
    <div className="space-y-5">
      <Link href={fromDoctor ? `/patients/${patient.id}` : "/vitals"} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <Icon name="chevronLeft" /> {fromDoctor ? "Back to prescription" : "Vitals"}
      </Link>
      <div className="flex flex-wrap items-center gap-4">
        {visit ? <TokenBadge token={visit.tokenNo} size="lg" /> : <Avatar name={patient.name} size="lg" />}
        <div className="min-w-0 flex-1">
          <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xl font-semibold tracking-tight text-slate-900">
            <span className="truncate">{patient.name}</span>
            <PatientIdBadge code={patientCode(patientPrefix(clinic), patient.patientNo)} />
          </h1>
          <p className="text-sm text-slate-500">{patientMeta(patient) || "No details"}</p>
        </div>
        {visit ? (
          <span className="rounded-full bg-emerald-50 px-3 py-1 text-sm text-emerald-800 ring-1 ring-emerald-200">
            In today&apos;s queue · {visit.status === "with_doctor" ? "with the doctor" : "waiting"}
          </span>
        ) : (
          // No vitals needed to join the queue: the patient can go straight to the doctor's list.
          <form action={addToQueue}>
            <input type="hidden" name="patientId" value={patient.id} />
            <SubmitButton className={`${btnPrimary} px-4`} pendingText="Adding…">
              <Icon name="plus" /> Add to queue without vitals
            </SubmitButton>
          </form>
        )}
      </div>
      <VitalsForm patientId={patient.id} ageYears={patient.ageYears} initial={open} inQueue={Boolean(visit)} back={fromDoctor ? "patient" : undefined} />
    </div>
  );
}

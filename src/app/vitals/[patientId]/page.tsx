// The vitals form for one patient. Opens today's waiting vitals for correction if there are any.
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Icon } from "@/components/ui/icons";
import { PageLoading } from "@/components/ui/loading";
import { PatientIdBadge, TokenBadge } from "@/components/ui/badges";
import { Avatar } from "@/components/ui/ui";
import { patientCode, patientPrefix } from "@/lib/clinic/branding";
import { VitalsForm } from "@/components/vitals/vitals-form";
import { getCurrentContext } from "@/lib/current-clinic";
import { patientMeta } from "@/lib/format";
import { getPatient } from "@/lib/patients";
import { openVitals } from "@/lib/vitals/store";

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
  const open = await openVitals(clinic.id, patient.id, clinic.timezone);
  const fromDoctor = back === "patient";

  return (
    <div className="space-y-5">
      <Link href={fromDoctor ? `/patients/${patient.id}` : "/vitals"} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <Icon name="chevronLeft" /> {fromDoctor ? "Back to prescription" : "Vitals"}
      </Link>
      <div className="flex flex-wrap items-center gap-4">
        {open ? <TokenBadge token={open.tokenNo} size="lg" /> : <Avatar name={patient.name} size="lg" />}
        <div className="min-w-0 flex-1">
          <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xl font-semibold tracking-tight text-slate-900">
            <span className="truncate">{patient.name}</span>
            <PatientIdBadge code={patientCode(patientPrefix(clinic), patient.patientNo)} />
          </h1>
          <p className="text-sm text-slate-500">{patientMeta(patient) || "No details"}</p>
        </div>
        {open ? (
          <span className="rounded-full bg-amber-50 px-3 py-1 text-sm text-amber-800 ring-1 ring-amber-200">Editing today&apos;s vitals</span>
        ) : (
          <span className="rounded-full bg-slate-100 px-3 py-1 text-sm text-slate-600">A token is given when you save</span>
        )}
      </div>
      <VitalsForm patientId={patient.id} ageYears={patient.ageYears} initial={open} back={fromDoctor ? "patient" : undefined} />
    </div>
  );
}

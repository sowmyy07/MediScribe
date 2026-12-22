// Home: today's numbers, find a returning patient by phone or name, or quickly add a new one.
import { Suspense } from "react";
import { NewPatientForm } from "@/components/new-patient-form";
import { LoadingPanel } from "@/components/ui/loading";
import { ListSkeleton, PatientList } from "@/components/patients/patient-list";
import { Icon } from "@/components/ui/icons";
import { Card, CardHeader, input } from "@/components/ui/ui";
import { Queue } from "@/components/visits/queue";
import { getCurrentContext } from "@/lib/current-clinic";
import { todayCounts } from "@/lib/visits";

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<div className="h-28 animate-pulse rounded-2xl bg-slate-100" />}>
        <Greeting />
      </Suspense>

      <Suspense fallback={<LoadingPanel label="Loading the waiting list…" />}>
        <Queue for="doctor" />
      </Suspense>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Card>
          <div className="p-4 sm:p-5">
            <form className="relative">
              <Icon name="search" className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-slate-400" />
              <input
                name="q"
                type="search"
                placeholder="Search by patient ID, phone or name"
                autoFocus
                autoComplete="off"
                aria-label="Search patients"
                className={`${input} w-full py-3 pl-11 text-base`}
              />
            </form>
          </div>
          <Suspense fallback={<ListSkeleton />}>
            <PatientList searchParams={searchParams} base="/patients" />
          </Suspense>
        </Card>

        <Card className="h-fit">
          <CardHeader icon="plus" title="New patient" />
          <div className="p-5">
            <Suspense fallback={<NewPatientForm />}>
              <NewPatientForRole />
            </Suspense>
          </div>
        </Card>
      </div>
    </div>
  );
}

function greetingFor(timeZone: string) {
  const hour = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone }));
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

async function Greeting() {
  const { clinic, me } = await getCurrentContext();
  const s = await todayCounts(clinic.id, clinic.timezone);
  const date = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: clinic.timezone });
  // "Patients today" grows live as the front desk (and later WhatsApp bookings) add people.
  const stats = [
    { label: "Patients today", value: s.total, tone: "text-slate-900", note: s.newPatients ? `${s.newPatients} new` : undefined },
    { label: "Waiting", value: s.waiting + s.withDoctor, tone: "text-amber-700", note: s.withDoctor ? `${s.withDoctor} with doctor` : undefined },
    { label: "Seen", value: s.done, tone: "text-emerald-700" },
    { label: "No-show", value: s.noShow, tone: "text-slate-500" },
  ];
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-sm text-slate-500">{date}</p>
        <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-slate-900">
          {greetingFor(clinic.timezone)}, {me.name}
        </h1>
      </div>
      <dl className="grid w-full grid-cols-2 gap-3 sm:w-auto sm:grid-cols-4">
        {stats.map((x) => (
          <div key={x.label} className="rounded-xl border border-slate-200/80 bg-white px-4 py-3 shadow-xs">
            <dt className="text-xs text-slate-500">{x.label}</dt>
            <dd className={`mt-0.5 text-2xl font-semibold tabular-nums ${x.tone}`}>
              {x.value}
              {x.note && <span className="ml-1.5 text-xs font-normal text-slate-500">{x.note}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Doctors go on to the prescription; front desk goes on to vitals. */
async function NewPatientForRole() {
  const { me } = await getCurrentContext();
  return <NewPatientForm next={me.canPrescribe ? undefined : "vitals"} />;
}

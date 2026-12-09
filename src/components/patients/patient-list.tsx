// Recent patients, or search results for ?q=. base decides where a click goes: the prescription
// (doctor) or the vitals form (nurse).
import Link from "@/components/ui/link";
import { Icon } from "@/components/ui/icons";
import { PatientIdBadge } from "@/components/ui/badges";
import { Avatar } from "@/components/ui/ui";
import { patientCode, patientPrefix } from "@/lib/clinic/branding";
import { getCurrentContext } from "@/lib/current-clinic";
import { patientMeta, timeAgo } from "@/lib/format";
import { type PatientListRow, recentPatients, searchPatients } from "@/lib/patients";

type Base = "/patients" | "/vitals";

export async function PatientList({ searchParams, base }: { searchParams: Promise<Record<string, string | string[] | undefined>>; base: Base }) {
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.trim() : "";
  const { clinic } = await getCurrentContext();
  const prefix = patientPrefix(clinic);
  const rows = query ? await searchPatients(clinic.id, query, prefix) : await recentPatients(clinic.id);

  return (
    <div className="border-t border-slate-100">
      <div className="flex items-center justify-between px-5 py-2.5">
        <h2 className="text-xs font-medium tracking-wide text-slate-500 uppercase">{query ? `Results for “${query}”` : "Recent patients"}</h2>
        {query && (
          <Link href={base === "/patients" ? "/" : base} className="text-xs text-brand hover:underline">
            Clear search
          </Link>
        )}
      </div>
      {rows.length === 0 ? (
        <div className="px-5 pt-6 pb-10 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
            <Icon name="users" className="size-6" />
          </span>
          <p className="mt-3 font-medium text-slate-700">{query ? "No patient found" : "No patients yet"}</p>
          <p className="mt-1 text-sm text-slate-500">Add them with the New patient form.</p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 pb-2">
          {rows.map((p) => (
            <PatientItem key={p.id} p={p} base={base} code={patientCode(prefix, p.patientNo)} />
          ))}
        </ul>
      )}
    </div>
  );
}

function PatientItem({ p, base, code }: { p: PatientListRow; base: Base; code: string }) {
  return (
    <li>
      <Link href={`${base}/${p.id}`} className="group flex items-center gap-3 px-5 py-3 hover:bg-slate-50">
        <Avatar name={p.name} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2">
            <span className="truncate font-medium text-slate-900">{p.name}</span>
            <PatientIdBadge code={code} />
          </p>
          <p className="truncate text-sm text-slate-500">{patientMeta(p) || "No details"}</p>
        </div>
        <div className="hidden text-right text-sm sm:block">
          <p className="text-slate-700">{p.lastVisit ? timeAgo(p.lastVisit) : "New"}</p>
          <p className="text-xs text-slate-400">{p.visits ? `${p.visits} visit${p.visits > 1 ? "s" : ""}` : "No visits yet"}</p>
        </div>
        <Icon name="chevronRight" className="size-4 text-slate-300 group-hover:text-slate-500" />
      </Link>
    </li>
  );
}

export function ListSkeleton() {
  return (
    <ul className="space-y-1 border-t border-slate-100 p-5">
      {[0, 1, 2, 3].map((i) => (
        <li key={i} className="flex items-center gap-3 py-2">
          <span className="size-10 animate-pulse rounded-full bg-slate-100" />
          <span className="h-4 w-48 animate-pulse rounded bg-slate-100" />
        </li>
      ))}
    </ul>
  );
}

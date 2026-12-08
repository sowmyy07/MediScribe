// Today's patients whose vitals are done and who are waiting to see the doctor, first come first.
import Link from "next/link";
import { PatientIdBadge, TokenBadge } from "@/components/ui/badges";
import { Icon } from "@/components/ui/icons";
import { patientCode, patientPrefix } from "@/lib/clinic/branding";
import { Card, CardHeader } from "@/components/ui/ui";
import { getCurrentContext } from "@/lib/current-clinic";
import { patientMeta } from "@/lib/format";
import { waitingList } from "@/lib/vitals/store";
import { VitalsChips } from "./vitals-chips";

/** for="doctor" opens the prescription; for="nurse" opens the vitals to correct them. */
export async function WaitingList({ for: who, highlight }: { for: "doctor" | "nurse"; highlight?: string }) {
  const { clinic } = await getCurrentContext();
  const list = await waitingList(clinic.id, clinic.timezone);
  const prefix = patientPrefix(clinic);
  const time = (d: Date) => d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: clinic.timezone });

  return (
    <Card>
      <CardHeader icon="clock" title="Waiting for the doctor" hint={list.length ? `${list.length} today` : undefined} />
      {list.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-slate-500">
          {who === "nurse" ? "Nobody waiting. Patients appear here after their vitals are saved." : "Nobody waiting. Patients appear here once the nurse saves their vitals."}
        </p>
      ) : (
        <ol className="divide-y divide-slate-100">
          {list.map(({ patient: p, vitals: v }) => (
            <li key={v.id} className={highlight === p.id ? "bg-brand-soft" : ""}>
              <Link
                href={who === "doctor" ? `/patients/${p.id}` : `/vitals/${p.id}`}
                className="group flex items-start gap-3 px-5 py-3 hover:bg-slate-50"
              >
                <TokenBadge token={v.tokenNo} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <p className="flex min-w-0 items-center gap-2">
                      <span className="truncate font-medium text-slate-900">{p.name}</span>
                      <PatientIdBadge code={patientCode(prefix, p.patientNo)} />
                    </p>
                    <p className="text-xs text-slate-500">
                      {time(v.createdAt)}
                      {v.recordedBy && ` · by ${v.recordedBy}`}
                    </p>
                  </div>
                  <p className="text-sm text-slate-500">{patientMeta(p) || "No details"}</p>
                  {v.notes && <p className="mt-1 text-sm text-slate-700">“{v.notes}”</p>}
                  <div className="mt-2">
                    <VitalsChips values={v} ageYears={p.ageYears} size="sm" />
                  </div>
                </div>
                <span className="mt-2 flex items-center gap-1 text-xs font-medium text-brand opacity-0 transition group-hover:opacity-100">
                  {who === "doctor" ? "See" : <><Icon name="edit" className="size-3.5" /> Edit</>}
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

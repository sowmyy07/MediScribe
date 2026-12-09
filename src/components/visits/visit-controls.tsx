"use client";
// Status and queue buttons on the patient screen. A click changes what the doctor sees at once
// (useOptimistic) while the save runs; if it fails, the screen goes back to the saved status.
import { useOptimistic, useTransition } from "react";
import { backToQueue, callIn, markNoShow, markSeen } from "@/app/actions";
import { Icon } from "@/components/ui/icons";
import { btnPrimary, btnSecondary } from "@/components/ui/ui";
import { holdLiveRefresh } from "@/components/live/live-updates";
import type { VisitStatus } from "@/lib/visits";

const STATUS: Record<VisitStatus, [string, string]> = {
  waiting: ["Waiting", "bg-amber-50 text-amber-800 ring-amber-200"],
  with_doctor: ["With doctor", "bg-brand-soft text-brand ring-brand-line"],
  done: ["Seen today", "bg-emerald-50 text-emerald-800 ring-emerald-200"],
  no_show: ["No-show", "bg-slate-100 text-slate-600 ring-slate-200"],
};

export function VisitControls({ visitId, patientId, status, seenAt }: { visitId: string; patientId: string; status: VisitStatus; seenAt?: string }) {
  const [shown, show] = useOptimistic(status);
  const [, start] = useTransition();
  const move = (to: VisitStatus, save: () => Promise<void>) =>
    start(async () => {
      holdLiveRefresh(); // this click already brings fresh data back
      show(to);
      await save();
    });
  const open = shown === "waiting" || shown === "with_doctor";

  return (
    <div className="flex flex-wrap items-center gap-2">
      {shown === "done" ? <SeenTick at={status === "done" ? seenAt : "just now"} /> : <StatusChip status={shown} />}
      {shown === "waiting" && (
        <button type="button" className={`${btnPrimary} px-3 py-1.5 text-xs`} onClick={() => move("with_doctor", () => callIn(visitId, patientId))}>
          Call in
        </button>
      )}
      {shown === "with_doctor" && (
        <button type="button" className={`${btnSecondary} py-1.5 text-xs`} onClick={() => move("waiting", () => backToQueue(visitId))}>
          Back to queue
        </button>
      )}
      {open && (
        <button type="button" className={`${btnSecondary} py-1.5 text-xs`} onClick={() => move("no_show", () => markNoShow(visitId))}>
          No-show
        </button>
      )}
      {open && (
        <button
          type="button"
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
          onClick={() => move("done", () => markSeen(visitId))}
        >
          <span className="flex size-5 items-center justify-center rounded-full bg-white text-emerald-600">
            <Icon name="check" className="size-3.5" />
          </span>
          Mark as seen
        </button>
      )}
    </div>
  );
}

/** Big green tick once the visit is complete: hard to miss. */
function SeenTick({ at }: { at?: string }) {
  return (
    <span className="inline-flex items-center gap-2.5 rounded-xl bg-emerald-600 py-1.5 pr-4 pl-1.5 text-white shadow-sm">
      <span className="flex size-8 items-center justify-center rounded-full bg-white text-emerald-600">
        <Icon name="check" className="size-5" />
      </span>
      <span className="leading-tight">
        <b className="block text-sm">Visit completed</b>
        {at && <span className="text-xs text-emerald-100">Seen {at === "just now" ? at : `at ${at}`}</span>}
      </span>
    </span>
  );
}

function StatusChip({ status }: { status: VisitStatus }) {
  const [label, cls] = STATUS[status];
  return <span className={`rounded-full px-3 py-1 text-sm font-medium ring-1 ring-inset ${cls}`}>{label}</span>;
}

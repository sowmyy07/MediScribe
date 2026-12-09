"use client";
// Keeps every screen current: listens to /api/live and re-fetches the page's data when anything
// changes for this hospital (a new patient, vitals saved, a prescription confirmed, settings changed).
// router.refresh() keeps what is typed in forms; only server data is updated.
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type Status = "connecting" | "live" | "offline";
const DEBOUNCE_MS = 250; // a save touching several rows refreshes once
const HOLD_MS = 1500;

// A click on this screen already brings fresh data back with its answer, so the live refresh its own
// change triggers is put off for a moment instead of loading the page twice on a slow server.
let holdUntil = 0;
export function holdLiveRefresh() {
  holdUntil = Date.now() + HOLD_MS;
}

export function LiveUpdates() {
  const router = useRouter();
  const [status, setStatus] = useState<Status>("connecting");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const refresh = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => router.refresh(), Math.max(DEBOUNCE_MS, holdUntil - Date.now()));
    };
    // Every form saved on this screen (vitals, add to queue, call in ...).
    document.addEventListener("submit", holdLiveRefresh, true);
    const es = new EventSource("/api/live");
    es.onopen = () => setStatus("live");
    es.onerror = () => setStatus(es.readyState === EventSource.CLOSED ? "offline" : "connecting");
    es.addEventListener("change", refresh);
    // Catch up after the laptop wakes or the tab comes back.
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      es.close();
      document.removeEventListener("visibilitychange", onVisible);
      document.removeEventListener("submit", holdLiveRefresh, true);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [router]);

  const style = {
    live: ["bg-emerald-500", "Live"],
    connecting: ["bg-amber-400", "Reconnecting…"],
    offline: ["bg-red-500", "Offline"],
  }[status];
  return (
    <span className="flex items-center gap-1.5 text-xs text-slate-500" title="Screens update by themselves when anything changes" role="status">
      <span className="relative flex size-2">
        {status === "live" && <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-60" />}
        <span className={`relative inline-flex size-2 rounded-full ${style[0]}`} />
      </span>
      <span className="hidden sm:inline">{style[1]}</span>
    </span>
  );
}

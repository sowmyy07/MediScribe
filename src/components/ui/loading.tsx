// Loading indicators: a spinner for buttons and small areas, and page skeletons shown while data loads.

export function Spinner({ className = "size-4", label }: { className?: string; label?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={`animate-spin ${className}`} role={label ? "status" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** A centred spinner with a short message, for a card or panel that is loading. */
export function LoadingPanel({ label, className = "" }: { label: string; className?: string }) {
  return (
    <div className={`flex items-center justify-center gap-2.5 rounded-2xl border border-slate-200/80 bg-white px-5 py-8 text-sm text-slate-500 shadow-xs ${className}`}>
      <Spinner className="size-5 text-brand" /> {label}
    </div>
  );
}

const bar = "animate-pulse rounded-lg bg-slate-200/70";

/** Page skeleton: title, then cards, with a spinner and message so it never looks frozen. */
export function PageLoading({ label = "Loading…", cards = 2 }: { label?: string; cards?: number }) {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <div className={`${bar} h-7 w-56`} />
          <div className={`${bar} h-4 w-80 max-w-full`} />
        </div>
        <span className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner className="size-5 text-brand" label={label} /> {label}
        </span>
      </div>
      {Array.from({ length: cards }, (_, i) => (
        <div key={i} className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className={`${bar} h-5 w-40`} />
          <div className={`${bar} h-10 w-full`} />
          <div className={`${bar} h-10 w-5/6`} />
        </div>
      ))}
    </div>
  );
}

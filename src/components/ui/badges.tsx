// Patient ID and token badges, used wherever a patient is shown.

/** Patient ID. size="lg" is the prominent one on the patient screen (brand colour, large). */
export function PatientIdBadge({ code, size = "sm" }: { code: string; size?: "sm" | "lg" }) {
  if (size === "lg") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-2.5 py-1 font-mono text-base font-bold tracking-wider text-white shadow-sm">
        <span className="text-[10px] font-semibold tracking-widest opacity-75">ID</span>
        {code}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-semibold tracking-wide text-slate-700 ring-1 ring-slate-200 ring-inset">
      {code}
    </span>
  );
}

/** The day's queue number, large so it can be called out from across the room. */
export function TokenBadge({ token, size = "md" }: { token: number; size?: "sm" | "md" | "lg" }) {
  const box = { sm: "h-10 min-w-10 px-2", md: "h-12 min-w-12 px-2.5", lg: "h-16 min-w-16 px-3" }[size];
  const num = { sm: "text-lg", md: "text-2xl", lg: "text-4xl" }[size];
  return (
    <span className={`inline-flex shrink-0 flex-col items-center justify-center rounded-xl bg-brand text-white shadow-sm ${box}`} title={`Token ${token}`}>
      <span className="text-[9px] leading-none font-semibold tracking-widest uppercase opacity-80">Token</span>
      <span className={`${num} leading-none font-bold tabular-nums`}>{token}</span>
    </span>
  );
}

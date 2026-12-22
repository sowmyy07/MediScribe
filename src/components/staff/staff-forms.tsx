"use client";
// Staff & access: the invite form and the buttons that hand back a link to share.
import { useActionState, useState } from "react";
import { inviteStaff, type LinkState } from "@/app/(app)/staff/actions";
import { btnGhost, btnPrimary, btnSecondary, input } from "@/components/ui/ui";

const ROLES = [
  { id: "front_desk", name: "Front desk", desc: "Queue, new patients, vitals and printing. Cannot write prescriptions or see the bill." },
  { id: "doctor", name: "Doctor", desc: "Patients, dictation, prescriptions and their own templates. Their name prints on prescriptions." },
  { id: "admin", name: "Admin", desc: "Everything, plus staff, hospital settings and Usage & bill. Link a doctor record if they also prescribe." },
] as const;

/** Shows a link to copy (and whether it was emailed), or an error. */
export function LinkResult({ state, what }: { state: LinkState; what: string }) {
  const [copied, setCopied] = useState(false);
  if (!state) return null;
  if ("error" in state)
    return (
      <p role="alert" className="text-sm text-red-700">
        {state.error}
      </p>
    );
  return (
    <div className="space-y-2 rounded-lg bg-brand-soft p-3 text-sm text-slate-700">
      <p>
        {state.emailed ? `Emailed to ${state.email}. ` : `Email isn't set up, so send this ${what} to ${state.email} yourself (WhatsApp works). `}
        Anyone with the link can use it, so send it only to them.
      </p>
      <div className="flex gap-2">
        <input readOnly value={state.url} className={`${input} min-w-0 flex-1 font-mono text-xs`} aria-label={`${what} link`} onFocus={(e) => e.target.select()} />
        <button
          type="button"
          className={btnSecondary}
          onClick={() => navigator.clipboard.writeText(state.url).then(() => setCopied(true))}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

export function InviteForm({ freeDoctors }: { freeDoctors: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(inviteStaff, undefined);
  const [role, setRole] = useState<(typeof ROLES)[number]["id"]>("front_desk");
  const current = ROLES.find((r) => r.id === role)!;
  return (
    <form action={action} className="space-y-4">
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex min-w-60 flex-[2] flex-col gap-1.5 text-sm font-medium text-slate-700">
          Email
          <input name="email" type="email" required className={input} />
        </label>
        <fieldset className="min-w-72 flex-[3]">
          <legend className="mb-1.5 text-sm font-medium text-slate-700">Role</legend>
          <div className="grid grid-cols-3 gap-1.5">
            {ROLES.map((r) => (
              <label
                key={r.id}
                className={`flex min-h-10 cursor-pointer items-center justify-center rounded-lg border text-sm font-semibold ${
                  role === r.id ? "border-2 border-brand bg-brand-soft text-brand-strong" : "border-slate-300 bg-white text-slate-700"
                }`}
              >
                <input type="radio" name="role" value={r.id} checked={role === r.id} onChange={() => setRole(r.id)} className="sr-only" />
                {r.name}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">{current.desc}</p>
      {role !== "front_desk" && (
        <label className="flex max-w-md flex-col gap-1.5 text-sm font-medium text-slate-700">
          Doctor record {role === "admin" && <span className="font-normal text-slate-500">(only if this admin also prescribes)</span>}
          <select name="doctorLink" defaultValue={role === "doctor" ? (freeDoctors[0]?.id ?? "new") : ""} key={role} className={input}>
            {role === "admin" && <option value="">Not a doctor</option>}
            {freeDoctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} (existing)
              </option>
            ))}
            <option value="new">New doctor (from the name they enter)</option>
          </select>
        </label>
      )}
      <LinkResult state={state} what="invite" />
      <div className="flex justify-end">
        <button type="submit" disabled={pending} className={btnPrimary}>
          {pending ? "Sending…" : "Send invite"}
        </button>
      </div>
    </form>
  );
}

/** A row button that asks the server for a link (new invite link, password reset link). */
export function LinkButton({ action, label, what }: { action: () => Promise<LinkState>; label: string; what: string }) {
  const [state, run, pending] = useActionState(action, undefined);
  return (
    <div className="space-y-2">
      <form action={run}>
        <button type="submit" disabled={pending} className={`${btnGhost} whitespace-nowrap`}>
          {pending ? "Working…" : label}
        </button>
      </form>
      <LinkResult state={state} what={what} />
    </div>
  );
}

/** Super admin: invite a hospital's admin, optionally linked to one of its doctor records. */
export function AdminInviteForm({ action, freeDoctors }: { action: (prev: LinkState, form: FormData) => Promise<LinkState>; freeDoctors: { id: string; name: string }[] }) {
  const [state, run, pending] = useActionState(action, undefined);
  return (
    <form action={run} className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-56 flex-1 flex-col gap-1 text-xs font-medium text-slate-600">
          Admin email
          <input name="email" type="email" required className={input} />
        </label>
        <label className="flex min-w-48 flex-col gap-1 text-xs font-medium text-slate-600">
          Doctor record
          <select name="doctorLink" defaultValue={freeDoctors[0]?.id ?? ""} className={input}>
            <option value="">Not a doctor</option>
            {freeDoctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
            <option value="new">New doctor</option>
          </select>
        </label>
        <button type="submit" disabled={pending} className={btnPrimary}>
          {pending ? "Inviting…" : "Invite admin"}
        </button>
      </div>
      <LinkResult state={state} what="invite" />
    </form>
  );
}

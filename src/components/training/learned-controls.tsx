"use client";
// Buttons for the "What it has learned" card: teach a name, keep/ignore/remove a word fix, add one by hand.
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { addFix, forgetName, ignoreMiss, setFix, teachMiss } from "@/app/actions";
import { Picker } from "@/components/rx/picker";
import { Spinner } from "@/components/ui/loading";
import { btnPrimary, input } from "@/components/ui/ui";

const small = "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium disabled:opacity-60";

/** One name it could not match: Teach opens the medicine/test search, Ignore hides it. */
export function TeachMiss({ id, kind, heard }: { id: string; kind: "drug" | "test"; heard: string }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="relative flex items-center gap-1">
      {pending && <Spinner className="size-3.5 text-brand" />}
      <button type="button" disabled={pending} onClick={() => setOpen(true)} className={`${small} bg-brand text-white hover:bg-brand/90`}>
        Teach
      </button>
      <button type="button" disabled={pending} onClick={() => start(() => ignoreMiss(id))} className={`${small} text-slate-500 hover:bg-slate-100`}>
        Ignore
      </button>
      {open && (
        <span className="absolute top-0 right-0">
          <Picker
            kind={kind}
            initialQuery={heard}
            suggestions={[]}
            onClose={() => setOpen(false)}
            onPick={(o) => {
              setOpen(false);
              start(async () => {
                const res = await teachMiss(id, o.id);
                setError(res.error ?? null);
              });
            }}
          />
        </span>
      )}
      {error && <span className="text-xs text-red-600">{error}</span>}
    </span>
  );
}

/** Keep / Ignore for a suggested fix, Remove for an active one. */
export function FixButtons({ id, status }: { id: string; status: "suggested" | "active" | "ignored" }) {
  const [pending, start] = useTransition();
  return (
    <span className="flex items-center gap-1">
      {pending && <Spinner className="size-3.5 text-brand" />}
      {status === "suggested" ? (
        <>
          <button type="button" disabled={pending} onClick={() => start(() => setFix(id, "active"))} className={`${small} bg-emerald-600 text-white hover:bg-emerald-700`}>
            Keep
          </button>
          <button type="button" disabled={pending} onClick={() => start(() => setFix(id, "ignored"))} className={`${small} text-slate-500 hover:bg-slate-100`}>
            Ignore
          </button>
        </>
      ) : (
        <button type="button" disabled={pending} onClick={() => start(() => setFix(id, "remove"))} className={`${small} text-slate-400 hover:text-red-600`}>
          Remove
        </button>
      )}
    </span>
  );
}

/** Undo a learned name that was learned wrong. */
export function ForgetName({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} onClick={() => start(() => forgetName(id))} className={`${small} text-slate-400 hover:text-red-600`} title="It learned this wrong: forget it">
      {pending ? <Spinner className="size-3" /> : "Forget"}
    </button>
  );
}

/** "When it hears ___ I mean ___", added by hand. */
export function AddFix() {
  const [state, action, pending] = useActionState(addFix, undefined);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.saved) form.current?.reset();
  }, [state]);
  return (
    <form ref={form} action={action} className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-slate-600">When it hears</span>
      <input name="heard" placeholder="bede" required className={`${input} w-32 py-1.5`} />
      <span className="text-slate-600">I mean</span>
      <input name="means" placeholder="BD" required className={`${input} w-32 py-1.5`} />
      <button type="submit" disabled={pending} className={`${btnPrimary} py-1.5 text-xs`}>
        {pending && <Spinner className="size-3.5" />} Add fix
      </button>
      {state?.error && <span className="w-full text-xs text-red-600">{state.error}</span>}
    </form>
  );
}

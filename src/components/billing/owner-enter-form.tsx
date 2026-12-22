"use client";
// The owner key form for the super admin area.
import { useActionState } from "react";
import { enterOwner } from "@/app/owner/actions";
import { btnPrimary, input } from "@/components/ui/ui";

export function OwnerEnterForm() {
  const [state, action, pending] = useActionState(enterOwner, undefined);
  return (
    <form action={action} className="space-y-3">
      <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
        Owner key
        <input name="key" type="password" autoComplete="current-password" required className={input} />
      </label>
      {state?.error && (
        <p role="alert" className="text-sm text-red-700">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className={btnPrimary}>
        {pending ? "Checking…" : "Enter"}
      </button>
    </form>
  );
}

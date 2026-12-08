"use client";
// Deletes a training example that was saved wrong; shows a spinner while it goes.
import { useFormStatus } from "react-dom";
import { deleteExample } from "@/app/actions";
import { Spinner } from "@/components/ui/loading";

function Button() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-red-600 disabled:opacity-60" title="Delete this example (if it was saved wrong)">
      {pending && <Spinner className="size-3" />} {pending ? "Deleting…" : "Delete"}
    </button>
  );
}

export function DeleteExample({ id }: { id: string }) {
  return (
    <form action={deleteExample.bind(null, id)}>
      <Button />
    </form>
  );
}

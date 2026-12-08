"use client";
// A form button that shows a spinner while its server action runs.
import { useFormStatus } from "react-dom";
import { Spinner } from "./loading";

export function SubmitButton({ children, className, pendingText }: { children: React.ReactNode; className: string; pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={className}>
      {pending && <Spinner className="size-3.5" />}
      {pending && pendingText ? pendingText : children}
    </button>
  );
}

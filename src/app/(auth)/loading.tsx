// Shown instantly while a sign-in page checks the session.
import { Spinner } from "@/components/ui/loading";

export default function Loading() {
  return (
    <div className="flex justify-center py-10" role="status" aria-label="Loading">
      <Spinner className="size-6" />
    </div>
  );
}

// Shown instantly while this page's data loads.
import { PageLoading } from "@/components/ui/loading";

export default function Loading() {
  return <PageLoading label="Preparing the print…" cards={1} />;
}

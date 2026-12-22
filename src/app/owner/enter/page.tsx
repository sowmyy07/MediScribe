// Entry to the super admin area with the OWNER_KEY from .env (kept apart from hospital logins).
import { notFound, redirect } from "next/navigation";
import { OwnerEnterForm } from "@/components/billing/owner-enter-form";
import { Card, PageTitle } from "@/components/ui/ui";
import { isOwner, ownerAreaEnabled } from "@/lib/billing/owner";

export default async function OwnerEnterPage() {
  if (!ownerAreaEnabled()) notFound();
  if (await isOwner()) redirect("/owner");
  return (
    <div className="mx-auto max-w-sm">
      <PageTitle title="Super admin" subtitle="Costs, profit and billing for every hospital." />
      <Card className="p-5">
        <OwnerEnterForm />
      </Card>
    </div>
  );
}

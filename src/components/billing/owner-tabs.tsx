// Tabs across the super admin pages, plus the way out.
import Link from "@/components/ui/link";
import { leaveOwner } from "@/app/owner/actions";
import { btnGhost } from "@/components/ui/ui";

export function OwnerTabs({ active }: { active: "hospitals" | "settings" }) {
  const tab = (on: boolean) => `rounded-lg px-3 py-2 text-sm font-medium ${on ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`;
  return (
    <div className="mb-6 flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
      <span className="mr-2 rounded-md bg-slate-900 px-2 py-0.5 text-xs font-semibold tracking-wide text-teal-300">SUPER ADMIN</span>
      <Link href="/owner" className={tab(active === "hospitals")}>
        All hospitals
      </Link>
      <Link href="/owner/settings" className={tab(active === "settings")}>
        Rates &amp; reconciliation
      </Link>
      <form action={leaveOwner} className="ml-auto">
        <button type="submit" className={btnGhost}>
          Leave
        </button>
      </form>
    </div>
  );
}

"use client";
// Sidebar links with the current page highlighted.
import Link from "@/components/ui/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/ui/icons";

type Need = "all" | "doctor" | "admin";
const LINKS: { href: string; label: string; icon: IconName; need: Need }[] = [
  { href: "/", label: "Patients", icon: "users", need: "all" },
  { href: "/vitals", label: "Front desk", icon: "activity", need: "all" },
  { href: "/training", label: "Training", icon: "spark", need: "doctor" },
  { href: "/settings", label: "Settings", icon: "settings", need: "admin" },
  { href: "/usage", label: "Usage & bill", icon: "receipt", need: "admin" },
  { href: "/staff", label: "Staff & access", icon: "key", need: "admin" },
];

/** Only the pages the signed-in person's role can open. */
export function NavLinks({ isAdmin, canPrescribe }: { isAdmin: boolean; canPrescribe: boolean }) {
  const path = usePathname();
  const links = LINKS.filter((l) => l.need === "all" || (l.need === "admin" ? isAdmin : canPrescribe));
  return (
    <nav className="flex gap-1 md:flex-col">
      {links.map((l) => {
        const active = l.href === "/" ? path === "/" || path.startsWith("/patients") || path.startsWith("/prescriptions") : path.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              active ? "bg-brand-soft text-brand" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <Icon name={l.icon} className="size-[18px]" />
            <span className="hidden sm:inline">{l.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

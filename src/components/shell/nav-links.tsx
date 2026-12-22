"use client";
// Sidebar links with the current page highlighted.
import Link from "@/components/ui/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/ui/icons";

const LINKS: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Patients", icon: "users" },
  { href: "/vitals", label: "Front desk", icon: "activity" },
  { href: "/training", label: "Training", icon: "spark" },
  { href: "/settings", label: "Settings", icon: "settings" },
  { href: "/usage", label: "Usage & bill", icon: "receipt" },
];

export function NavLinks() {
  const path = usePathname();
  return (
    <nav className="flex gap-1 md:flex-col">
      {LINKS.map((l) => {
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

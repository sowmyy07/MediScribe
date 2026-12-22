// App frame: the hospital's logo and name, navigation, and who is signed in. Hidden when printing.
import { Suspense } from "react";
import { Avatar } from "@/components/ui/ui";
import { DEFAULT_BRAND, initials, isHex } from "@/lib/clinic/branding";
import { getCurrentContext } from "@/lib/current-clinic";
import { LiveUpdates } from "@/components/live/live-updates";
import { NavLinks } from "./nav-links";
import { signOut } from "@/app/(auth)/actions";
import { Icon } from "@/components/ui/icons";

/** Sets the hospital's colour for the whole app (validated #rrggbb, so it is safe inside <style>). */
export async function BrandStyle() {
  const { clinic } = await getCurrentContext();
  const color = isHex(clinic.brandColor) ? clinic.brandColor : DEFAULT_BRAND;
  return <style>{`:root{--brand:${color}}`}</style>;
}

export function Sidebar() {
  return (
    <aside className="no-print sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white/95 px-3 py-2 backdrop-blur md:h-screen md:w-64 md:shrink-0 md:flex-col md:items-stretch md:gap-6 md:border-r md:border-b-0 md:px-4 md:py-5">
      <Suspense fallback={<div className="h-10 w-40 animate-pulse rounded-lg bg-slate-100" />}>
        <Brand />
      </Suspense>
      <div className="ml-auto md:ml-0 md:flex-1">
        {/* usePathname is request data: stream it in */}
        <Suspense fallback={<div className="h-9 md:h-28" />}>
          <Nav />
        </Suspense>
      </div>
      <div className="md:px-1">
        <LiveUpdates />
      </div>
      <Suspense fallback={null}>
        <Who />
      </Suspense>
    </aside>
  );
}

async function Brand() {
  const { clinic } = await getCurrentContext();
  return (
    <div className="flex min-w-0 items-center gap-2.5 md:px-1">
      {clinic.logoDataUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- small data: URL logo
        <img src={clinic.logoDataUrl} alt="" className="size-9 shrink-0 rounded-lg object-contain" />
      ) : (
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand text-sm font-bold text-white">
          {initials(clinic.name)}
        </span>
      )}
      <div className="min-w-0">
        <p className="truncate text-sm leading-tight font-semibold text-slate-900">{clinic.name}</p>
        <p className="hidden truncate text-xs text-slate-500 md:block">{clinic.tagline || "Voice prescriptions"}</p>
      </div>
    </div>
  );
}

async function Nav() {
  const { me } = await getCurrentContext();
  return <NavLinks isAdmin={me.isAdmin} canPrescribe={me.canPrescribe} />;
}

async function Who() {
  const { me } = await getCurrentContext();
  const role = me.isAdmin ? (me.canPrescribe ? "Admin, Doctor" : "Admin") : me.canPrescribe ? "Doctor" : "Front desk";
  return (
    <div className="flex items-center gap-2 md:border-t md:border-slate-100 md:pt-3">
      <div className="hidden min-w-0 flex-1 items-center gap-2.5 md:flex">
        <Avatar name={me.name} size="sm" />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-slate-900">{me.name}</p>
          <p className="truncate text-xs text-slate-500">{role}</p>
        </div>
      </div>
      <form action={signOut}>
        <button type="submit" className="flex items-center gap-1.5 rounded-lg px-2 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900" title="Sign out">
          <Icon name="logout" className="size-[18px]" />
          <span className="sr-only md:not-sr-only">Sign out</span>
        </button>
      </form>
    </div>
  );
}

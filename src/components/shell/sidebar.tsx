// App frame: the hospital's logo and name, navigation, and who is signed in. Hidden when printing.
import { Suspense } from "react";
import { Avatar } from "@/components/ui/ui";
import { DEFAULT_BRAND, initials, isHex } from "@/lib/clinic/branding";
import { getCurrentContext } from "@/lib/current-clinic";
import { LiveUpdates } from "@/components/live/live-updates";
import { NavLinks } from "./nav-links";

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
          <NavLinks />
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

async function Who() {
  const { doctor } = await getCurrentContext();
  return (
    <div className="hidden md:block">
      <div className="flex items-center gap-2.5 border-t border-slate-100 pt-3">
        <Avatar name={doctor.name} size="sm" />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-slate-900">{doctor.name}</p>
          <p className="truncate text-xs text-slate-500">{doctor.qualification || "Doctor"}</p>
        </div>
      </div>
    </div>
  );
}

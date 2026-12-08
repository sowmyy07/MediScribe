// The hospital's printed header and footer, for hospitals that print on plain paper.
// Also used as the live preview on the Settings page.
import type { Clinic, Doctor } from "@/lib/current-clinic";
import { initials } from "@/lib/clinic/branding";

type HeadClinic = Pick<Clinic, "name" | "tagline" | "address" | "phone" | "email" | "logoDataUrl" | "brandColor">;
type HeadDoctor = Pick<Doctor, "name" | "qualification" | "registrationNo">;

export function Letterhead({ clinic, doctor }: { clinic: HeadClinic; doctor: HeadDoctor }) {
  const contact = [clinic.phone && `Ph: ${clinic.phone}`, clinic.email].filter(Boolean).join("  ·  ");
  return (
    <header className="flex items-start justify-between gap-6 border-b-2 pb-3" style={{ borderColor: clinic.brandColor }}>
      <div className="flex min-w-0 items-start gap-3">
        {clinic.logoDataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- small data: URL logo
          <img src={clinic.logoDataUrl} alt="" className="h-[18mm] w-[18mm] object-contain" />
        ) : (
          <span className="flex h-[16mm] w-[16mm] shrink-0 items-center justify-center rounded-lg text-[16pt] font-bold text-white" style={{ background: clinic.brandColor }}>
            {initials(clinic.name)}
          </span>
        )}
        <div className="min-w-0">
          <p className="text-[18pt] leading-tight font-bold" style={{ color: clinic.brandColor }}>
            {clinic.name}
          </p>
          {clinic.tagline && <p className="text-[10pt] text-slate-600">{clinic.tagline}</p>}
          {clinic.address && <p className="mt-0.5 text-[9pt] whitespace-pre-line text-slate-600">{clinic.address}</p>}
          {contact && <p className="text-[9pt] text-slate-600">{contact}</p>}
        </div>
      </div>
      <div className="shrink-0 text-right text-[10pt]">
        <p className="text-[12pt] font-semibold">{doctor.name}</p>
        {doctor.qualification && <p className="text-slate-600">{doctor.qualification}</p>}
        {doctor.registrationNo && <p className="text-slate-600">Reg. No. {doctor.registrationNo}</p>}
      </div>
    </header>
  );
}

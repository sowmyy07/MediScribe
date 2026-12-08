// Settings: everything that makes the app this hospital's own. The engine behind it is the same for all.
import { Suspense } from "react";
import { SettingsForm } from "@/components/settings/settings-form";
import { PageTitle } from "@/components/ui/ui";
import { patientPrefix } from "@/lib/clinic/branding";
import { getCurrentContext } from "@/lib/current-clinic";

export default function SettingsPage() {
  return (
    <div>
      <PageTitle title="Settings" subtitle="Your hospital's name, look, doctor and how prescriptions print." />
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-slate-100" />}>
        <Settings />
      </Suspense>
    </div>
  );
}

async function Settings() {
  const { clinic, doctor } = await getCurrentContext();
  return (
    <div className="space-y-6">
      <SettingsForm
        clinic={{
          name: clinic.name,
          tagline: clinic.tagline ?? "",
          address: clinic.address ?? "",
          phone: clinic.phone ?? "",
          email: clinic.email ?? "",
          logoDataUrl: clinic.logoDataUrl,
          brandColor: clinic.brandColor,
          timezone: clinic.timezone,
          letterpadMode: clinic.letterpadMode,
          letterpadTopMarginMm: clinic.letterpadTopMarginMm,
          letterpadBottomMarginMm: clinic.letterpadBottomMarginMm,
          rxFooter: clinic.rxFooter ?? "",
          patientIdPrefix: clinic.patientIdPrefix ?? "",
          prefixFallback: patientPrefix({ name: clinic.name, patientIdPrefix: null }),
        }}
        doctor={{ name: doctor.name, qualification: doctor.qualification ?? "", registrationNo: doctor.registrationNo ?? "" }}
      />
    </div>
  );
}

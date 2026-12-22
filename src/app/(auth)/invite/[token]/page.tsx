import Link from "next/link";
import { InviteForm } from "@/components/auth/forms";
import { findInvite, ROLE_LABEL } from "@/lib/auth/staff";
import { initials } from "@/lib/clinic/branding";

// A small page that reads the request first: render it in one go rather than streaming.
export const instant = false;

export const metadata = { title: "Accept invite · Dhanvaani" };

const CAN: Record<string, { can: string; cannot: string }> = {
  admin: { can: "do everything: patients, prescriptions (if you're a doctor), staff, settings and the bill.", cannot: "" },
  doctor: { can: "see patients, dictate and confirm prescriptions, manage your templates.", cannot: "manage staff or see the bill." },
  front_desk: { can: "manage the queue, add patients, record vitals, print prescriptions.", cannot: "write or change prescriptions, see the bill." },
};

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const invite = await findInvite(token);
  if (!invite)
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-slate-900">This invite doesn&apos;t work any more</h1>
        <p className="text-slate-600">It has expired (invites last 7 days) or was already used. Ask your hospital admin to send a new one.</p>
        <Link href="/sign-in" className="font-semibold text-brand hover:underline">
          Go to sign in
        </Link>
      </div>
    );
  const { staff: row, clinicName, doctorName } = invite;
  const rights = CAN[row.role];
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <span className="flex size-11 items-center justify-center rounded-xl bg-[#0f766e] font-bold text-white">{initials(clinicName)}</span>
        <div>
          <p className="font-semibold text-slate-900">{clinicName}</p>
          <p className="text-sm text-slate-500">on Dhanvaani</p>
        </div>
      </div>
      <div>
        <h1 className="text-2xl font-bold text-slate-900">You&apos;re invited</h1>
        <p className="mt-2 text-slate-600">
          <b className="text-slate-900">{row.invitedBy}</b> added you as <b className="text-slate-900">{ROLE_LABEL[row.role]}</b>
          {doctorName ? ` (doctor record: ${doctorName})` : ""}. Set up your account to start.
        </p>
      </div>
      <div className="rounded-xl bg-brand-soft px-4 py-3 text-sm leading-relaxed text-slate-700">
        <b className="text-slate-900">You can</b> {rights.can}
        {rights.cannot && (
          <>
            <br />
            <b className="text-slate-900">You can&apos;t</b> {rights.cannot}
          </>
        )}
      </div>
      <InviteForm token={token} email={row.email} />
      <p className="text-center text-sm text-slate-500">This invite works only for {row.email}. Not you? Ignore it.</p>
    </div>
  );
}

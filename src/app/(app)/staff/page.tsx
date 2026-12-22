// Staff & access (admins): who can sign in to this hospital and what each person can do.
import { InviteForm, LinkButton } from "@/components/staff/staff-forms";
import { btnGhost, Card, CardHeader, PageTitle } from "@/components/ui/ui";
import { emailEnabled } from "@/lib/auth/email";
import { adminCount, freeDoctors, ROLE_LABEL, staffList } from "@/lib/auth/staff";
import { requireAdmin } from "@/lib/current-clinic";
import { timeAgo } from "@/lib/format";
import { changeRole, newInviteLink, removeStaff, resetLink, restoreStaff } from "./actions";

export const metadata = { title: "Staff & access · Dhanvaani" };

const PILL = {
  active: "bg-brand-soft text-brand-strong",
  invited: "bg-orange-50 text-orange-800",
  removed: "bg-slate-100 text-slate-600",
} as const;

export default async function StaffPage() {
  const { clinic, me } = await requireAdmin();
  const [people, free, admins] = await Promise.all([staffList(clinic.id), freeDoctors(clinic.id), adminCount(clinic.id)]);
  return (
    <div className="space-y-6">
      <PageTitle title="Staff & access" subtitle="Who can sign in to this hospital, and what each person can do." />

      <Card>
        <CardHeader icon="plus" title="Invite someone" hint={emailEnabled() ? "They get an email with a link" : "You get a link to send them"} />
        <div className="p-5">
          <InviteForm freeDoctors={free} />
        </div>
      </Card>

      <Card>
        <CardHeader icon="users" title="People" hint={`${people.filter((p) => p.status === "active").length} with access`} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-xs font-semibold text-slate-500">
                <th className="px-5 py-2.5">Name</th>
                <th className="px-3 py-2.5">Role</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Last sign-in</th>
                <th className="px-5 py-2.5">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {people.map((p) => {
                const lastAdmin = p.role === "admin" && p.status === "active" && admins <= 1;
                return (
                  <tr key={p.id} className="border-b border-slate-50 align-top">
                    <td className="px-5 py-3">
                      <p className="font-medium text-slate-900">
                        {p.name || "Not joined yet"}
                        {p.userId === me.userId && <span className="ml-1.5 text-xs font-normal text-slate-500">(you)</span>}
                      </p>
                      <p className="text-slate-500">{p.email}</p>
                    </td>
                    <td className="px-3 py-3">
                      {p.status === "removed" || lastAdmin ? (
                        <span>{ROLE_LABEL[p.role]}</span>
                      ) : (
                        <form action={changeRole.bind(null, p.id)} className="flex items-center gap-1.5">
                          <label className="sr-only" htmlFor={`role-${p.id}`}>
                            Role for {p.email}
                          </label>
                          <select id={`role-${p.id}`} name="role" defaultValue={p.role} className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm">
                            <option value="front_desk">Front desk</option>
                            <option value="doctor">Doctor</option>
                            <option value="admin">Admin</option>
                          </select>
                          <button type="submit" className={btnGhost}>
                            Save
                          </button>
                        </form>
                      )}
                      {p.doctorName && <p className="mt-1 text-xs text-slate-500">Doctor record: {p.doctorName}</p>}
                      {lastAdmin && <p className="mt-1 text-xs text-slate-500">The only admin</p>}
                    </td>
                    <td className="px-3 py-3">
                      <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${PILL[p.status]}`}>
                        {p.status === "active" ? "Active" : p.status === "invited" ? "Invited" : "Removed"}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-slate-600">
                      {p.status === "invited"
                        ? p.inviteExpiresAt && p.inviteExpiresAt < new Date()
                          ? "Invite expired"
                          : "Waiting to join"
                        : p.lastSignInAt
                          ? timeAgo(p.lastSignInAt)
                          : "Never"}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex flex-col items-end gap-1">
                        {p.status === "invited" && <LinkButton action={newInviteLink.bind(null, p.id)} label="New invite link" what="invite" />}
                        {p.status === "active" && <LinkButton action={resetLink.bind(null, p.id)} label="Password reset link" what="reset" />}
                        {p.status === "removed" && p.userId && (
                          <form action={restoreStaff.bind(null, p.id)}>
                            <button type="submit" className={btnGhost}>
                              Restore
                            </button>
                          </form>
                        )}
                        {p.status !== "removed" && !lastAdmin && (
                          <form action={removeStaff.bind(null, p.id)}>
                            <button type="submit" className={`${btnGhost} text-red-700 hover:bg-red-50`}>
                              {p.status === "invited" ? "Cancel invite" : "Remove"}
                            </button>
                          </form>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="p-5">
          <h2 className="font-semibold text-slate-900">Lost or shared phone?</h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">
            Removing someone signs them out everywhere at once. Their past prescriptions stay, with their name on them.
          </p>
        </Card>
        <Card className="p-5">
          <h2 className="font-semibold text-slate-900">At least one admin</h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">You can&apos;t remove or demote the last admin, so the hospital is never locked out.</p>
        </Card>
      </div>
    </div>
  );
}

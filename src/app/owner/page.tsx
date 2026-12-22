// Super admin: every hospital's bill, what we pay the providers and for the platform, and the profit.
import Link from "@/components/ui/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { inviteHospitalAdmin, issueInvoices, saveClinicPlan, setInvoicePaid } from "@/app/owner/actions";
import { AdminInviteForm } from "@/components/staff/staff-forms";
import { freeDoctors, staffList } from "@/lib/auth/staff";
import { allClinics } from "@/lib/billing/usage";
import { OwnerTabs } from "@/components/billing/owner-tabs";
import { Icon } from "@/components/ui/icons";
import { PageLoading } from "@/components/ui/loading";
import { SubmitButton } from "@/components/ui/submit-button";
import { btnGhost, btnPrimary, btnSecondary, Card, CardHeader, input, PageTitle } from "@/components/ui/ui";
import { estimateMonth, inr, isMonth, monthLabel, monthOf, shiftMonth } from "@/lib/billing/money";
import { clinicRows, invoicesForMonth, lastMonth, overdueInvoices, platformCostList, requireOwner } from "@/lib/billing/owner";

export default function OwnerPage({ searchParams }: PageProps<"/owner">) {
  return (
    <Suspense fallback={<PageLoading label="Adding up every hospital…" cards={3} />}>
      <Owner searchParams={searchParams} />
    </Suspense>
  );
}

async function Owner({ searchParams }: { searchParams: PageProps<"/owner">["searchParams"] }) {
  await connection(); // "this month" depends on the request time
  await requireOwner();
  const { month: asked } = await searchParams;
  const current = monthOf();
  const month = isMonth(asked) && asked <= current ? asked : current;
  const open = month === current;
  const prev = lastMonth();
  const [rows, platform, overdue, prevInvoices] = await Promise.all([clinicRows(month), platformCostList(), overdueInvoices(), invoicesForMonth(prev)]);
  const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((t, r) => t + f(r), 0);
  const billed = sum((r) => r.billed);
  const cost = sum((r) => r.cost);
  const platformTotal = platform.reduce((t, p) => t + Number(p.monthlyInr), 0);
  const profit = billed - cost - platformTotal;
  const profitEstimate = estimateMonth(sum((r) => r.usageCharge) - cost, month) + sum((r) => r.fee) - platformTotal;
  const nearBudget = open ? rows.filter((r) => r.budgetInr && (r.billed / r.budgetInr) * 100 >= r.budgetAlertPct) : [];
  const notIssued = rows.filter((r) => !prevInvoices.has(r.id)).length;

  return (
    <div>
      <OwnerTabs active="hospitals" />
      <PageTitle
        title={`All hospitals · ${monthLabel(month)}`}
        subtitle={open ? "So far this month. What hospitals pay, what you pay, and what you keep." : "What hospitals paid, what you paid, and what you kept."}
        action={
          <nav aria-label="Month" className="flex items-center gap-2">
            <Link href={`/owner?month=${shiftMonth(month, -1)}`} className={btnSecondary} aria-label="Previous month">
              ‹
            </Link>
            {!open && (
              <Link href={`/owner?month=${shiftMonth(month, 1)}`} className={btnSecondary} aria-label="Next month">
                ›
              </Link>
            )}
          </nav>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Billed to hospitals" value={inr(billed, true)} note={`${plural(rows.length, "hospital")} · ${plural(sum((r) => r.doctors), "doctor")}`} />
        <Tile label="Voice + AI, paid by you" value={inr(cost, true)} note="Deepgram + Anthropic" />
        <Tile label="Platform costs" value={inr(platformTotal, true)} note="Hosting, database, domain" />
        <div className="rounded-2xl bg-brand p-5 text-white">
          <p className="text-sm text-white/85">Your profit</p>
          <p className="mt-1 text-2xl font-bold">{inr(profit, true)}</p>
          <p className="mt-1 text-xs text-white/85">{open ? `Estimate for the month: ${inr(profitEstimate, true)}` : "After all costs"}</p>
        </div>
      </div>

      <Card className="mt-6">
        <CardHeader icon="hospital" title="Hospitals" hint="Profit before platform costs" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">Hospital</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Plan &amp; fee / doctor</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Doctors</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Usage billed</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Service fee</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Your cost</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Profit</th>
                <th scope="col" className="px-4 py-2.5 font-medium">{monthLabel(prev).split(" ")[0]} invoice</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const inv = prevInvoices.get(r.id);
                return (
                  <tr key={r.id} className="border-t border-slate-100 align-middle">
                    <th scope="row" className="px-4 py-3 text-left font-semibold text-slate-900">{r.name}</th>
                    <td className="px-4 py-2">
                      <form action={saveClinicPlan} className="flex items-center gap-1.5">
                        <input type="hidden" name="id" value={r.id} />
                        <select name="plan" defaultValue={r.plan} aria-label={`Plan for ${r.name}`} className={`${input} py-1`}>
                          <option value="voice">Voice</option>
                          <option value="token">Token only</option>
                        </select>
                        <input name="serviceFeeInr" type="number" min={0} step={1} defaultValue={r.serviceFeeInr} aria-label={`Fee per doctor for ${r.name}`} className={`${input} w-24 py-1`} />
                        <SubmitButton className={btnGhost}>Save</SubmitButton>
                      </form>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{r.doctors}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{inr(r.usageCharge)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{inr(r.fee, true)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{inr(r.cost)}</td>
                    <td className="px-4 py-3 text-right font-semibold text-brand tabular-nums">{inr(r.profit)}</td>
                    <td className="px-4 py-3">
                      {inv ? (
                        <form action={setInvoicePaid} className="flex items-center gap-2">
                          <input type="hidden" name="id" value={inv.id} />
                          <input type="hidden" name="paid" value={inv.paidAt ? "0" : "1"} />
                          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${inv.paidAt ? "bg-green-100 text-green-800" : "bg-orange-100 text-orange-800"}`}>{inv.paidAt ? "Paid" : `Due ${inr(Number(inv.totalInr), true)}`}</span>
                          <SubmitButton className={btnGhost}>{inv.paidAt ? "Undo" : "Mark paid"}</SubmitButton>
                        </form>
                      ) : (
                        <span className="text-xs text-slate-500">Not issued</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 bg-slate-50 font-semibold">
                <th scope="row" className="px-4 py-3 text-left">Total</th>
                <td />
                <td className="px-4 py-3 text-right tabular-nums">{sum((r) => r.doctors)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{inr(sum((r) => r.usageCharge))}</td>
                <td className="px-4 py-3 text-right tabular-nums">{inr(sum((r) => r.fee), true)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{inr(cost)}</td>
                <td className="px-4 py-3 text-right text-brand tabular-nums">{inr(billed - cost)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        {notIssued > 0 && (
          <form action={issueInvoices} className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-4">
            <input type="hidden" name="month" value={prev} />
            <p className="text-sm text-slate-600">
              {notIssued} hospital{notIssued === 1 ? " has" : "s have"} no invoice for {monthLabel(prev)} yet. Issuing freezes the bill; hospitals see it on their invoice page.
            </p>
            <SubmitButton className={btnPrimary} pendingText="Issuing…">
              Issue {monthLabel(prev).split(" ")[0]} invoices
            </SubmitButton>
          </form>
        )}
      </Card>

      <HospitalLogins />

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader icon="settings" title="Platform costs" hint="Only you see these" action={<Link href="/owner/settings" className="text-sm font-medium text-brand hover:underline">Edit</Link>} />
          <ul className="divide-y divide-slate-100 px-5">
            {platform.map((p) => (
              <li key={p.id} className="flex justify-between py-2.5 text-sm">
                <span>{p.name}</span>
                <b className="tabular-nums">{inr(Number(p.monthlyInr), true)}</b>
              </li>
            ))}
            {platform.length === 0 && <li className="py-3 text-sm text-slate-500">None added yet. Add hosting, database and domain in Rates &amp; reconciliation.</li>}
            <li className="flex justify-between py-2.5 text-sm font-bold">
              <span>Total</span>
              <span className="tabular-nums">{inr(platformTotal, true)}</span>
            </li>
          </ul>
        </Card>
        <Card>
          <CardHeader icon="alert" title="Needs your attention" />
          <div className="space-y-2.5 p-5 text-sm">
            {overdue.map((o) => (
              <p key={o.id} className="rounded-xl border border-orange-200 bg-orange-50 px-4 py-3">
                <b>{o.clinic}</b> hasn&apos;t paid {o.number} ({inr(Number(o.totalInr), true)}), issued {o.issuedAt.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}.
              </p>
            ))}
            {nearBudget.map((r) => (
              <p key={r.id} className="rounded-xl border border-orange-200 bg-orange-50 px-4 py-3">
                <b>{r.name}</b> is at {Math.round((r.billed / r.budgetInr!) * 100)}% of its budget.
              </p>
            ))}
            {overdue.length === 0 && nearBudget.length === 0 && (
              <p className="flex items-center gap-2 text-slate-500">
                <Icon name="check" /> Nothing needs you right now.
              </p>
            )}
            <p className="pt-1 text-xs text-slate-500">Check prepaid credit left in the Deepgram and Anthropic consoles.</p>
          </div>
        </Card>
      </div>
    </div>
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <Card className="p-5">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
      <p className="mt-1 text-xs text-slate-500">{note}</p>
    </Card>
  );
}

/** Each hospital's admins, and a form to invite one (hospitals manage everyone else themselves). */
async function HospitalLogins() {
  const hospitals = await allClinics();
  const rows = await Promise.all(hospitals.map(async (h) => ({ ...h, people: await staffList(h.id), free: await freeDoctors(h.id) })));
  return (
    <Card className="mt-6">
      <CardHeader icon="key" title="Hospital admins" hint="You invite each hospital's admin; they invite their own staff" />
      <ul className="divide-y divide-slate-100">
        {rows.map((h) => {
          const admins = h.people.filter((p) => p.role === "admin" && p.status !== "removed");
          return (
            <li key={h.id} className="grid gap-3 px-5 py-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
              <div>
                <p className="font-semibold text-slate-900">{h.name}</p>
                {admins.length ? (
                  <ul className="mt-1 space-y-0.5 text-sm text-slate-600">
                    {admins.map((a) => (
                      <li key={a.id}>
                        {a.email} · {a.status === "active" ? "active" : "invited"}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-sm text-orange-800">No admin yet: nobody can sign in to this hospital.</p>
                )}
              </div>
              <AdminInviteForm action={inviteHospitalAdmin.bind(null, h.id)} freeDoctors={h.free} />
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

// The month's invoice: the frozen copy once the super admin has issued it, a live preview before that.
import Link from "@/components/ui/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PrintButton } from "@/components/billing/print-button";
import { PageLoading } from "@/components/ui/loading";
import { getCurrentContext } from "@/lib/current-clinic";
import { inr, isMonth, monthLabel, monthOf, shiftMonth } from "@/lib/billing/money";
import { clinicBill, getSettings, invoiceFor } from "@/lib/billing/usage";

export default function InvoicePage({ searchParams }: PageProps<"/usage/invoice">) {
  return (
    <Suspense fallback={<PageLoading label="Preparing the invoice…" cards={1} />}>
      <Invoice searchParams={searchParams} />
    </Suspense>
  );
}

async function Invoice({ searchParams }: { searchParams: PageProps<"/usage/invoice">["searchParams"] }) {
  await connection(); // "this month" depends on the request time
  const { month: asked } = await searchParams;
  const month = isMonth(asked) && asked <= monthOf() ? asked : monthOf();
  const { clinic } = await getCurrentContext();
  const [issued, seller] = await Promise.all([invoiceFor(clinic.id, month), getSettings()]);
  const live = issued ? null : await clinicBill(clinic, month);
  const lines = issued
    ? {
        minutes: Number(issued.voiceMinutes),
        voice: Number(issued.voiceInr),
        reads: issued.aiReads,
        ai: Number(issued.aiInr),
        doctors: issued.doctors,
        feePer: issued.feePerDoctorInr,
        total: Number(issued.totalInr),
      }
    : { minutes: live!.usage.voiceSeconds / 60, voice: live!.usage.voiceCharge, reads: live!.usage.aiReads, ai: live!.usage.aiCharge, doctors: live!.doctors, feePer: live!.feePerDoctor, total: live!.total };
  const date = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const due = issued ? new Date(issued.issuedAt.getTime() + 7 * 86_400_000) : null;
  const status = issued?.paidAt ? `PAID · ${date(issued.paidAt)}` : issued ? `DUE · ${date(due!)}` : month === monthOf() ? "PREVIEW · month still running" : "NOT ISSUED YET";
  const statusCls = issued?.paidAt ? "bg-green-100 text-green-800" : issued ? "bg-orange-100 text-orange-800" : "bg-slate-100 text-slate-700";
  const rows: [string, string, string, string, number][] = [
    ["Voice to text", "Doctor's dictation, medical speech model", `${lines.minutes.toFixed(1)} min`, lines.minutes ? inr(lines.voice / lines.minutes) : "—", lines.voice],
    ["AI prescription reader", "Reads each dictation and fills the prescription", `${lines.reads}`, lines.reads ? `~${inr(lines.ai / lines.reads)}` : "—", lines.ai],
    ["Service, maintenance & support", "All features, updates and support", `${lines.doctors} doctor${lines.doctors === 1 ? "" : "s"}`, inr(lines.feePer), lines.doctors * lines.feePer],
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link href={`/usage?month=${month}`} className="text-sm font-medium text-brand hover:underline">
          ← Back to Usage &amp; bill
        </Link>
        <div className="flex items-center gap-3">
          {month < monthOf() && (
            <Link href={`/usage/invoice?month=${shiftMonth(month, 1)}`} className="text-sm text-slate-600 hover:underline">
              Next month
            </Link>
          )}
          <PrintButton />
        </div>
      </div>

      <article className="space-y-7 rounded-xl border border-slate-200 bg-white p-8 text-slate-900 sm:p-12 print:border-0 print:p-0">
        <header className="flex flex-wrap justify-between gap-6 sm:flex-nowrap">
          <div className="min-w-0">
            <p className="text-xl font-bold">Dhanvaani</p>
            <p className="mt-2 text-sm leading-6 whitespace-pre-line text-slate-600">
              {[seller.sellerName, seller.sellerAddress, [seller.sellerPhone, seller.sellerEmail].filter(Boolean).join(" · "), seller.sellerGstin && `GSTIN: ${seller.sellerGstin}`].filter(Boolean).join("\n") ||
                "Your details appear here once they are filled in the super admin settings."}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <h1 className="text-2xl font-bold tracking-wide">INVOICE</h1>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              {issued ? (
                <>
                  No. <b className="text-slate-900">{issued.number}</b>
                  <br />
                  Date: {date(issued.issuedAt)}
                  <br />
                  Due: {date(due!)}
                </>
              ) : (
                "Not yet issued"
              )}
            </p>
            <span className={`mt-2 inline-block rounded-full px-3 py-1 text-xs font-bold ${statusCls}`}>{status}</span>
          </div>
        </header>

        <div className="flex flex-wrap gap-10 rounded-lg bg-slate-50 px-5 py-4 text-sm print:bg-transparent print:px-0">
          <div>
            <p className="text-xs font-semibold text-slate-500">BILLED TO</p>
            <p className="mt-1 font-semibold">{clinic.name}</p>
            {clinic.address && <p className="whitespace-pre-line text-slate-600">{clinic.address}</p>}
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500">PERIOD</p>
            <p className="mt-1 font-semibold">{monthLabel(month)}</p>
            <p className="text-slate-600">Plan: {clinic.plan === "voice" ? "Voice prescriptions" : "Token system"}</p>
          </div>
        </div>

        <table className="w-full text-sm">
          <thead>
            <tr className="border-b-2 border-slate-900 text-left text-xs text-slate-500">
              <th scope="col" className="py-2 font-semibold">Description</th>
              <th scope="col" className="py-2 text-right font-semibold">Quantity</th>
              <th scope="col" className="py-2 text-right font-semibold">Rate</th>
              <th scope="col" className="py-2 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([name, about, qty, rate, amount]) => (
              <tr key={name} className="border-b border-slate-200 align-top">
                <td className="py-3">
                  <p className="font-semibold">{name}</p>
                  <p className="text-xs text-slate-500">{about}</p>
                </td>
                <td className="py-3 text-right tabular-nums">{qty}</td>
                <td className="py-3 text-right tabular-nums">{rate}</td>
                <td className="py-3 text-right tabular-nums">{inr(amount)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-slate-900 text-base font-bold">
              <th scope="row" colSpan={3} className="py-3 text-left">
                Total
              </th>
              <td className="py-3 text-right text-brand tabular-nums">{inr(lines.total)}</td>
            </tr>
          </tfoot>
        </table>

        <div className="flex flex-wrap justify-between gap-6 border-t border-slate-200 pt-5 text-sm text-slate-600">
          <p className="leading-6">
            <b className="text-slate-900">Pay by</b>
            <br />
            {seller.sellerUpi ? `UPI: ${seller.sellerUpi}` : "Payment details are on the way."}
          </p>
          <p className="max-w-xs text-xs leading-5">Usage is measured by the app for each recording and each AI read. Voice is billed per minute; the AI reader by the text it reads and writes.</p>
        </div>
      </article>
    </div>
  );
}

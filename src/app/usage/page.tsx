// Usage & bill: what this hospital used in a month (voice minutes, AI reads and tokens) and what it costs.
// Hospital admins only once logins arrive. Our own costs and hosting are never shown here.
import Link from "@/components/ui/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Icon } from "@/components/ui/icons";
import { PageLoading } from "@/components/ui/loading";
import { btnPrimary, btnSecondary, Card, CardHeader, PageTitle } from "@/components/ui/ui";
import { getCurrentContext } from "@/lib/current-clinic";
import { chargeRate, count, daysInMonth, inr, isMonth, monthLabel, monthOf, shiftMonth } from "@/lib/billing/money";
import { clinicBill, dailyMinutes, getSettings, invoiceFor, ratesOf } from "@/lib/billing/usage";

export default function UsagePage({ searchParams }: PageProps<"/usage">) {
  return (
    <div>
      <PageTitle
        title="Usage & bill"
        subtitle="What your hospital used this month and what it costs."
        action={
          <Link href="/usage/budget" className={btnSecondary}>
            <Icon name="settings" /> Budget & alerts
          </Link>
        }
      />
      <Suspense fallback={<PageLoading label="Adding up usage…" cards={3} />}>
        <Usage searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Usage({ searchParams }: { searchParams: PageProps<"/usage">["searchParams"] }) {
  await connection(); // "this month" depends on the request time
  const { month: asked } = await searchParams;
  const current = monthOf();
  const month = isMonth(asked) && asked <= current ? asked : current;
  const open = month === current;
  const { clinic } = await getCurrentContext();
  const [bill, days, settings, invoice] = await Promise.all([clinicBill(clinic, month), dailyMinutes(clinic.id, month, daysInMonth(month)), getSettings(), invoiceFor(clinic.id, month)]);
  const rates = ratesOf(settings);
  const u = bill.usage;
  const minutes = u.voiceSeconds / 60;
  const budgetPct = clinic.budgetInr ? Math.round((bill.total / clinic.budgetInr) * 100) : null;
  const overAlert = budgetPct !== null && budgetPct >= clinic.budgetAlertPct;
  const maxDay = Math.max(1, ...days);
  const today = open ? Number(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(8, 10)) : days.length;
  const tokenRows = [
    { label: "Dictation text in", tokens: u.tokensIn, usd: rates.aiInPerMUsd },
    { label: "Medicine list, read from cache", tokens: u.tokensCacheRead, usd: rates.aiCacheReadPerMUsd },
    { label: "Medicine list, saved to cache", tokens: u.tokensCacheWrite, usd: rates.aiCacheWritePerMUsd },
    { label: "Filled prescription out", tokens: u.tokensOut, usd: rates.aiOutPerMUsd },
  ];

  return (
    <div className="space-y-6">
      <nav aria-label="Month" className="flex flex-wrap items-center gap-2">
        <Link href={`/usage?month=${shiftMonth(month, -1)}`} className={btnSecondary} aria-label="Previous month">
          ‹
        </Link>
        <span className="min-w-40 text-center font-semibold text-slate-900">{monthLabel(month)}</span>
        {!open && (
          <Link href={`/usage?month=${shiftMonth(month, 1)}`} className={btnSecondary} aria-label="Next month">
            ›
          </Link>
        )}
        {!open && (
          <Link href="/usage" className="text-sm font-medium text-brand hover:underline">
            This month
          </Link>
        )}
      </nav>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl bg-brand p-5 text-white">
          <p className="text-sm text-white/85">{open ? `So far (1–${today} ${monthLabel(month).split(" ")[0].slice(0, 3)})` : `${monthLabel(month).split(" ")[0]} bill`}</p>
          <p className="mt-1 text-3xl font-bold">{inr(bill.total)}</p>
          <p className="mt-1 text-sm text-white/85">
            {invoice?.paidAt ? `Paid on ${invoice.paidAt.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : `Voice ${inr(u.voiceCharge, true)} + AI ${inr(u.aiCharge, true)} + service ${inr(bill.fee, true)}`}
          </p>
        </div>
        <Card className="p-5">
          <p className="text-sm text-slate-500">{open ? "Estimate for the full month" : "Prescriptions read by AI"}</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{open ? inr(bill.estimate, true) : count(u.aiReads)}</p>
          <p className="mt-1 text-sm text-slate-500">{open ? `At this pace, by ${daysInMonth(month)} ${monthLabel(month).split(" ")[0].slice(0, 3)}` : `${count(minutes)} voice minutes`}</p>
        </Card>
        <Card className="p-5">
          <p className="text-sm text-slate-500">{clinic.budgetInr ? `Monthly budget ${inr(clinic.budgetInr, true)}` : "No monthly budget set"}</p>
          {budgetPct !== null ? (
            <>
              <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${budgetPct}% of the budget used`}>
                <div className={`h-full ${overAlert ? "bg-orange-600" : "bg-brand"}`} style={{ width: `${Math.min(100, budgetPct)}%` }} />
              </div>
              <p className="mt-2 text-sm text-slate-500">
                {budgetPct}% used · alert at {clinic.budgetAlertPct}%
              </p>
            </>
          ) : (
            <Link href="/usage/budget" className="mt-2 inline-block text-sm font-medium text-brand hover:underline">
              Set a budget
            </Link>
          )}
        </Card>
      </div>

      {overAlert && open && (
        <p role="status" className="flex items-center gap-2 rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-900">
          <Icon name="alert" /> {budgetPct}% of this month&apos;s budget is used.
          {clinic.budgetAction === "pause_ai" && (budgetPct >= 100 ? " The AI reader is paused; the built-in reader fills prescriptions." : " The AI reader pauses when it is reached.")}
          {clinic.budgetAction === "pause_all" && (budgetPct >= 100 ? " Voice and the AI reader are paused; doctors type prescriptions." : " Voice and the AI reader pause when it is reached.")}
        </p>
      )}
      {open && <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">This month is still running. The bill is final on the 1st of next month.</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader icon="mic" title="Voice to text" hint="Medical speech model" />
          <div className="space-y-4 p-5">
            <Stats
              items={[
                ["Minutes recorded", count(minutes)],
                ["Rate", `${inr(chargeRate(rates.voicePerMinUsd, rates))} / min`],
                ["Cost", inr(u.voiceCharge)],
              ]}
            />
            <div className="flex h-20 items-end gap-0.5 border-b border-slate-200" role="img" aria-label="Voice minutes per day">
              {days.map((d, i) => (
                <div key={i} title={`${i + 1}: ${d.toFixed(1)} min`} className={`flex-1 rounded-t-sm ${d ? "bg-teal-500" : "bg-slate-100"}`} style={{ height: `${Math.max(4, (d / maxDay) * 80)}px` }} />
              ))}
            </div>
            <p className="text-xs text-slate-500">
              Minutes per day
              {u.voiceRecordings > 0 && ` · ${u.voiceRecordings} recordings, about ${Math.round(u.voiceSeconds / u.voiceRecordings)} seconds each`}
            </p>
          </div>
        </Card>

        <Card>
          <CardHeader icon="spark" title="AI prescription reader" />
          <div className="space-y-4 p-5">
            <Stats
              items={[
                ["Prescriptions read", count(u.aiReads)],
                ["Average", u.aiReads ? `${inr(u.aiCharge / u.aiReads)} each` : "—"],
                ["Cost", inr(u.aiCharge)],
              ]}
            />
            <details className="rounded-xl border border-slate-200">
              <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-brand">Token details</summary>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-left text-xs text-slate-500">
                    <tr>
                      <th scope="col" className="px-4 py-2 font-medium">Token type</th>
                      <th scope="col" className="px-4 py-2 text-right font-medium">Tokens</th>
                      <th scope="col" className="px-4 py-2 text-right font-medium">Rate / million</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tokenRows.map((r) => (
                      <tr key={r.label} className="border-t border-slate-100">
                        <th scope="row" className="px-4 py-2 text-left font-normal">{r.label}</th>
                        <td className="px-4 py-2 text-right tabular-nums">{count(r.tokens)}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{inr(chargeRate(r.usd, rates))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
            <p className="text-xs text-slate-500">If the AI is unavailable or paused, the built-in reader fills the prescription at no cost.</p>
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader
          icon="calendar"
          title={open ? `${monthLabel(month)} so far` : `${monthLabel(month)} bill`}
          action={
            <Link href={`/usage/invoice?month=${month}`} className={btnPrimary}>
              <Icon name="printer" /> {open ? "Preview invoice" : "Invoice"}
            </Link>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th scope="col" className="px-5 py-2.5 font-medium">Service</th>
                <th scope="col" className="px-5 py-2.5 font-medium">Used</th>
                <th scope="col" className="px-5 py-2.5 font-medium">Rate</th>
                <th scope="col" className="px-5 py-2.5 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody>
              <BillRow name="Voice to text" used={`${count(minutes)} min`} rate={`${inr(chargeRate(rates.voicePerMinUsd, rates))} / min`} amount={u.voiceCharge} />
              <BillRow name="AI prescription reader" used={`${count(u.aiReads)} prescriptions`} rate="by tokens" amount={u.aiCharge} />
              <BillRow name="Service, maintenance & support" used={`${bill.doctors} doctor${bill.doctors === 1 ? "" : "s"}`} rate={`${inr(bill.feePerDoctor, true)} / doctor`} amount={bill.fee} />
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 font-semibold">
                <th scope="row" colSpan={3} className="px-5 py-3 text-left">
                  {open ? "Total so far" : "Total"}
                </th>
                <td className="px-5 py-3 text-right text-brand tabular-nums">{inr(bill.total)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>
    </div>
  );
}

function Stats({ items }: { items: [string, string][] }) {
  return (
    <div className="flex flex-wrap gap-x-8 gap-y-3">
      {items.map(([label, value], i) => (
        <div key={label}>
          <p className="text-xs text-slate-500">{label}</p>
          <p className={`text-xl font-bold tabular-nums ${i === items.length - 1 ? "text-brand" : "text-slate-900"}`}>{value}</p>
        </div>
      ))}
    </div>
  );
}

function BillRow({ name, used, rate, amount }: { name: string; used: string; rate: string; amount: number }) {
  return (
    <tr className="border-t border-slate-100">
      <th scope="row" className="px-5 py-3 text-left font-medium text-slate-900">{name}</th>
      <td className="px-5 py-3 text-slate-600">{used}</td>
      <td className="px-5 py-3 text-slate-600">{rate}</td>
      <td className="px-5 py-3 text-right tabular-nums">{inr(amount)}</td>
    </tr>
  );
}

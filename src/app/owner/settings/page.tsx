// Super admin: provider prices, dollar rate and markup, invoice details, platform costs, and the monthly
// check of the app's recorded usage against each provider's own bill.
import Link from "@/components/ui/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { addPlatformCost, removePlatformCost, saveBillingSettings, saveProviderCheck } from "@/app/owner/actions";
import { OwnerTabs } from "@/components/billing/owner-tabs";
import { PageLoading } from "@/components/ui/loading";
import { SubmitButton } from "@/components/ui/submit-button";
import { btnGhost, btnPrimary, btnSecondary, Card, CardHeader, input, PageTitle } from "@/components/ui/ui";
import { chargeRate, inr, isMonth, monthLabel, monthOf, shiftMonth } from "@/lib/billing/money";
import { lastMonth, platformCostList, reconciliation, requireOwner } from "@/lib/billing/owner";
import { getSettings, ratesOf } from "@/lib/billing/usage";

export default function OwnerSettingsPage({ searchParams }: PageProps<"/owner/settings">) {
  return (
    <Suspense fallback={<PageLoading label="Loading rates…" cards={3} />}>
      <OwnerSettings searchParams={searchParams} />
    </Suspense>
  );
}

async function OwnerSettings({ searchParams }: { searchParams: PageProps<"/owner/settings">["searchParams"] }) {
  await connection(); // "this month" depends on the request time
  await requireOwner();
  const { month: asked } = await searchParams;
  const month = isMonth(asked) && asked <= monthOf() ? asked : lastMonth();
  const [settings, platform, checks] = await Promise.all([getSettings(), platformCostList(), reconciliation(month)]);
  const rates = ratesOf(settings);
  const rateRows = [
    { name: "voicePerMinUsd", label: "Voice to text, per minute", unit: "min", value: settings.voicePerMinUsd, usd: rates.voicePerMinUsd },
    { name: "aiInPerMUsd", label: "AI text in, per million tokens", unit: "M", value: settings.aiInPerMUsd, usd: rates.aiInPerMUsd },
    { name: "aiCacheReadPerMUsd", label: "AI cache read, per million", unit: "M", value: settings.aiCacheReadPerMUsd, usd: rates.aiCacheReadPerMUsd },
    { name: "aiCacheWritePerMUsd", label: "AI cache write, per million", unit: "M", value: settings.aiCacheWritePerMUsd, usd: rates.aiCacheWritePerMUsd },
    { name: "aiOutPerMUsd", label: "AI text out, per million tokens", unit: "M", value: settings.aiOutPerMUsd, usd: rates.aiOutPerMUsd },
  ];
  const seller = [
    { name: "sellerName", label: "Your name or business", value: settings.sellerName },
    { name: "sellerAddress", label: "Address", value: settings.sellerAddress },
    { name: "sellerPhone", label: "Phone", value: settings.sellerPhone },
    { name: "sellerEmail", label: "Email", value: settings.sellerEmail },
    { name: "sellerGstin", label: "GSTIN (if registered)", value: settings.sellerGstin },
    { name: "sellerUpi", label: "UPI ID for payments", value: settings.sellerUpi },
  ];

  return (
    <div>
      <OwnerTabs active="settings" />
      <PageTitle title="Rates & reconciliation" subtitle="What each service costs you, what hospitals are charged, and a monthly check against the providers' own bills." />

      <form action={saveBillingSettings} className="space-y-6">
        <Card>
          <CardHeader icon="receipt" title="Rates" hint={`Last changed ${settings.updatedAt.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`} />
          <div className="space-y-4 p-5">
            <div className="flex flex-wrap gap-4">
              <Field name="usdInr" label="Dollar rate (₹ per $)" value={settings.usdInr} step="0.01" />
              <Field name="markupPct" label="Markup on usage (%)" value={settings.markupPct} step="0.5" />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th scope="col" className="px-4 py-2 font-medium">Service</th>
                    <th scope="col" className="px-4 py-2 font-medium">Provider price ($)</th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">Your cost</th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">Hospital pays</th>
                  </tr>
                </thead>
                <tbody>
                  {rateRows.map((r) => (
                    <tr key={r.name} className="border-t border-slate-100">
                      <th scope="row" className="px-4 py-2 text-left font-normal">{r.label}</th>
                      <td className="px-4 py-2">
                        <input name={r.name} type="number" min={0} step="any" defaultValue={r.value} aria-label={`${r.label}, dollars`} className={`${input} w-32 py-1`} />
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums">{inr(r.usd * rates.usdInr)}</td>
                      <td className="px-4 py-2 text-right font-semibold text-brand tabular-nums">{inr(chargeRate(r.usd, rates))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-slate-500">New rates apply to usage from now on. Past usage keeps the rates it was recorded with, so old bills never change.</p>
          </div>
        </Card>

        <Card>
          <CardHeader icon="edit" title="Your details on invoices" />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            {seller.map((f) => (
              <label key={f.name} className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
                {f.label}
                <input name={f.name} defaultValue={f.value ?? ""} maxLength={300} className={input} />
              </label>
            ))}
          </div>
        </Card>

        <div className="flex justify-end">
          <SubmitButton className={btnPrimary} pendingText="Saving…">
            Save rates and details
          </SubmitButton>
        </div>
      </form>

      <Card className="mt-6">
        <CardHeader icon="settings" title="Platform costs" hint="Monthly, only you see these" />
        <ul className="divide-y divide-slate-100 px-5">
          {platform.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span>{p.name}</span>
              <span className="flex items-center gap-2">
                <b className="tabular-nums">{inr(Number(p.monthlyInr), true)}</b>
                <form action={removePlatformCost}>
                  <input type="hidden" name="id" value={p.id} />
                  <SubmitButton className={btnGhost}>Remove</SubmitButton>
                </form>
              </span>
            </li>
          ))}
        </ul>
        <form action={addPlatformCost} className="flex flex-wrap items-end gap-3 border-t border-slate-100 p-5">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
            Name
            <input name="name" required maxLength={80} placeholder="Render Starter (hosting)" className={`${input} w-64`} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
            ₹ per month
            <input name="monthlyInr" type="number" min={0} step="1" required className={`${input} w-32`} />
          </label>
          <SubmitButton className={btnSecondary}>Add</SubmitButton>
        </form>
      </Card>

      <Card className="mt-6">
        <CardHeader
          icon="check"
          title={`${monthLabel(month)}: app vs provider bills`}
          action={
            <span className="flex items-center gap-2 text-sm">
              <Link href={`/owner/settings?month=${shiftMonth(month, -1)}`} className="text-brand hover:underline">
                ‹ Earlier
              </Link>
              {month < lastMonth() && (
                <Link href={`/owner/settings?month=${shiftMonth(month, 1)}`} className="text-brand hover:underline">
                  Later ›
                </Link>
              )}
            </span>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">Provider</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">App recorded</th>
                <th scope="col" className="px-4 py-2 font-medium">Provider console ($)</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Difference</th>
                <th scope="col" className="px-4 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((c) => {
                const off = c.diffPct !== null && Math.abs(c.diffPct) > 3;
                return (
                  <tr key={c.provider} className="border-t border-slate-100">
                    <th scope="row" className="px-4 py-2 text-left font-medium capitalize">{c.provider}</th>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {c.detail} · ${c.appUsd.toFixed(2)}
                    </td>
                    <td className="px-4 py-2">
                      <form action={saveProviderCheck} className="flex items-center gap-1.5">
                        <input type="hidden" name="month" value={month} />
                        <input type="hidden" name="provider" value={c.provider} />
                        <input name="consoleUsd" type="number" min={0} step="0.01" defaultValue={c.consoleUsd ?? ""} aria-label={`${c.provider} console total in dollars`} className={`${input} w-28 py-1`} />
                        <SubmitButton className={btnGhost}>Save</SubmitButton>
                      </form>
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{c.diffPct === null ? "—" : `${c.diffPct > 0 ? "+" : ""}${c.diffPct.toFixed(1)}%`}</td>
                    <td className="px-4 py-2">
                      {c.diffPct === null ? <span className="text-slate-500">Enter the console total</span> : off ? <span className="font-semibold text-orange-700">Check this</span> : <span className="font-semibold text-green-700">Matches</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="px-5 py-4 text-xs text-slate-500">Type each console&apos;s total once a month. A difference over 3% is flagged, so missed recordings or failed calls get noticed before invoices go out.</p>
      </Card>
    </div>
  );
}

function Field({ name, label, value, step }: { name: string; label: string; value: string; step: string }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
      {label}
      <input name={name} type="number" min={0} step={step} defaultValue={value} className={`${input} w-36`} />
    </label>
  );
}

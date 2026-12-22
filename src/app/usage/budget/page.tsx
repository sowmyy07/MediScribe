// Budget & alerts: the hospital admin caps the month's spend and chooses what pauses when it is reached.
import Link from "@/components/ui/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { saveBudget } from "@/app/usage/actions";
import { PageLoading } from "@/components/ui/loading";
import { SubmitButton } from "@/components/ui/submit-button";
import { btnPrimary, btnSecondary, Card, CardHeader, input, PageTitle } from "@/components/ui/ui";
import { getCurrentContext } from "@/lib/current-clinic";
import { inr, monthOf } from "@/lib/billing/money";
import { clinicBill } from "@/lib/billing/usage";

const ACTIONS = [
  { value: "keep", title: "Keep working, just show the alert", about: "Nothing stops. The bill may go above the budget." },
  { value: "pause_ai", title: "Pause the AI reader, keep voice", about: "Dictation still works; the built-in reader fills prescriptions at no cost." },
  { value: "pause_all", title: "Pause voice and the AI reader", about: "Doctors type prescriptions. The queue, vitals and printing keep working." },
] as const;

export default function BudgetPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle title="Budget & alerts" subtitle="A monthly limit, so the bill never surprises you. The service fee is always the same." />
      <Suspense fallback={<PageLoading label="Loading budget…" cards={2} />}>
        <Budget />
      </Suspense>
    </div>
  );
}

async function Budget() {
  await connection(); // "this month" depends on the request time
  const { clinic } = await getCurrentContext();
  const bill = await clinicBill(clinic, monthOf());
  return (
    <form action={saveBudget} className="space-y-5">
      <Card>
        <CardHeader icon="calendar" title="Monthly budget" />
        <div className="space-y-4 p-5">
          <div className="flex flex-wrap items-end gap-4">
            <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
              Total for the month (₹)
              <input name="budget" type="number" min={0} step={100} defaultValue={clinic.budgetInr ?? ""} placeholder="No budget" className={`${input} w-44 text-base`} />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium text-slate-700">
              Alert at (%)
              <input name="alertPct" type="number" min={10} max={100} step={5} defaultValue={clinic.budgetAlertPct} className={`${input} w-28 text-base`} />
            </label>
          </div>
          <p className="text-sm text-slate-500">
            Includes the service fee of {inr(bill.fee, true)}. So far this month: <b className="text-slate-900">{inr(bill.total, true)}</b>, estimate {inr(bill.estimate, true)}. Leave empty for no budget.
          </p>
        </div>
      </Card>

      <Card>
        <CardHeader icon="alert" title="When the budget is reached" />
        <fieldset className="space-y-3 p-5">
          <legend className="sr-only">When the budget is reached</legend>
          {ACTIONS.map((a) => (
            <label key={a.value} className="flex cursor-pointer gap-3 rounded-xl border border-slate-200 p-4 has-checked:border-brand has-checked:bg-brand-soft">
              <input type="radio" name="action" value={a.value} defaultChecked={clinic.budgetAction === a.value} className="mt-1 size-4 accent-[var(--brand)]" />
              <span>
                <span className="block font-medium text-slate-900">{a.title}</span>
                <span className="block text-sm text-slate-500">{a.about}</span>
              </span>
            </label>
          ))}
          <p className="text-xs text-slate-500">The alert shows on the Usage &amp; bill page. Email alerts come later.</p>
        </fieldset>
      </Card>

      <div className="flex justify-end gap-3">
        <Link href="/usage" className={btnSecondary}>
          Cancel
        </Link>
        <SubmitButton className={btnPrimary} pendingText="Saving…">
          Save
        </SubmitButton>
      </div>
    </form>
  );
}

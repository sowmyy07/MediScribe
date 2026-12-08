// Training: dictate (or type) real prescriptions, correct them, save them as examples.
// Each example teaches the reader names it misheard and the doctor's usual doses, and the score on the
// right re-reads every example so you can see it get better, and which sentences it still gets wrong.
import { Suspense } from "react";
import { deleteExample } from "@/app/actions";
import { PrescriptionEditor } from "@/components/rx/prescription-editor";
import { Icon } from "@/components/ui/icons";
import { Card, CardHeader, PageTitle } from "@/components/ui/ui";
import { getCurrentContext } from "@/lib/current-clinic";
import type { Field } from "@/lib/rx/compare";
import { evaluateExamples } from "@/lib/rx/evaluate";

export default function TrainingPage() {
  return (
    <div className="space-y-4">
      <PageTitle
        title="Training"
        subtitle="Speak or type a prescription the way the doctor says it, correct every row, and save it as an example. Nothing here is printed or added to a patient."
      />
      <PrescriptionEditor
        patientId={null}
        history={[]}
        mode="example"
        side={
          <Suspense fallback={<Card className="p-5 text-sm text-slate-500">Scoring examples…</Card>}>
            <Score />
          </Suspense>
        }
      />
    </div>
  );
}

const FIELD_LABELS: Record<Field, string> = {
  medicine: "Medicine names",
  dose: "Doses",
  days: "Durations",
  food: "Food timing",
  test: "Tests",
  review: "Review dates",
};

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

async function Score() {
  const { clinic } = await getCurrentContext();
  const { results, passed, score } = await evaluateExamples(clinic.id);
  const failing = results.filter((r) => !r.pass);
  const passing = results.filter((r) => r.pass);

  return (
    <Card>
      <CardHeader icon="spark" title="How well it reads" />
      <div className="space-y-4 p-5 text-sm">
      <div>
        {results.length === 0 ? (
          <p className="mt-1 text-slate-500">No examples yet. Save a few and the score appears here.</p>
        ) : (
          <>
            <p className="text-4xl font-semibold tracking-tight text-brand">{pct(passed, results.length)}%</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-brand" style={{ width: `${pct(passed, results.length)}%` }} />
            </div>
            <p className="mt-2 text-slate-500">
              {passed} of {results.length} examples read exactly right
            </p>
            <table className="mt-3 w-full">
              <tbody>
                {(Object.keys(FIELD_LABELS) as Field[])
                  .filter((f) => score[f][1] > 0)
                  .map((f) => (
                    <tr key={f}>
                      <td className="py-0.5 text-slate-600">{FIELD_LABELS[f]}</td>
                      <td className="py-0.5 text-right tabular-nums">
                        {score[f][0]}/{score[f][1]}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </>
        )}
      </div>

      {failing.length > 0 && (
        <div>
          <h3 className="mb-2 flex items-center gap-1.5 font-semibold text-amber-800">
            <Icon name="alert" /> Still read wrong ({failing.length})
          </h3>
          <ul className="space-y-2">
            {failing.map((r) => (
              <li key={r.id} className="rounded-lg border border-amber-200 bg-amber-50 p-2">
                <p className="text-slate-800">“{r.transcript}”</p>
                <ul className="mt-1 list-disc pl-4 text-amber-900">
                  {r.diffs.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
                <DeleteButton id={r.id} />
              </li>
            ))}
          </ul>
        </div>
      )}

      {passing.length > 0 && (
        <details>
          <summary className="cursor-pointer font-semibold text-green-800">Read right ({passing.length})</summary>
          <ul className="mt-1 space-y-1">
            {passing.map((r) => (
              <li key={r.id} className="flex items-start justify-between gap-2 text-slate-600">
                <span>“{r.transcript}”</span>
                <DeleteButton id={r.id} />
              </li>
            ))}
          </ul>
        </details>
      )}
      </div>
    </Card>
  );
}

function DeleteButton({ id }: { id: string }) {
  return (
    <form action={deleteExample.bind(null, id)}>
      <button type="submit" className="text-xs text-slate-400 hover:text-red-600" title="Delete this example (if it was saved wrong)">
        Delete
      </button>
    </form>
  );
}

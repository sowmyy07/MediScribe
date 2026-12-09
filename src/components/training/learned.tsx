// "What it has learned": names it could not match (teach them), word fixes for words speech-to-text
// mishears (suggested from the doctor's edits, or added by hand), and the names learned from corrections.
import { Icon } from "@/components/ui/icons";
import { Card, CardHeader } from "@/components/ui/ui";
import { getCurrentContext } from "@/lib/current-clinic";
import { AUTO_KEEP_AFTER, learnedSoFar } from "@/lib/stt/learning";
import { AddFix, FixButtons, ForgetName, TeachMiss } from "./learned-controls";

const times = (n: number) => (n === 1 ? "once" : `${n} times`);

export async function Learned() {
  const { clinic } = await getCurrentContext();
  const { fixes, misses, names, counts } = await learnedSoFar(clinic.id);
  const suggested = fixes.filter((f) => f.status === "suggested");
  const active = fixes.filter((f) => f.status === "active");

  return (
    <Card>
      <CardHeader icon="mic" title="What it has learned" hint={`${counts.names} names · ${counts.fixes} word fixes`} />
      <div className="grid gap-6 p-5 text-sm lg:grid-cols-3">
        {/* 1. Names it could not match */}
        <section>
          <h3 className="font-semibold text-slate-900">Could not understand</h3>
          <p className="mt-0.5 text-xs text-slate-500">Medicines and tests it heard but could not match. Teach each one once.</p>
          {misses.length === 0 ? (
            <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-slate-500">Nothing waiting. Words it cannot match will appear here.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
              {misses.map((m) => (
                <li key={m.id} className="flex items-center gap-2 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-slate-800">“{m.heard}”</p>
                    <p className="text-xs text-slate-500">
                      {m.kind === "drug" ? "Medicine" : "Test"} · heard {times(m.seen)}
                    </p>
                  </div>
                  <TeachMiss id={m.id} kind={m.kind} heard={m.heard} />
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 2. Word fixes */}
        <section>
          <h3 className="font-semibold text-slate-900">Word fixes</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            When you correct the heard text and press Read again, it suggests a fix. Keep it, or it starts using it by itself after the same correction {AUTO_KEEP_AFTER} times.
          </p>
          {suggested.length > 0 && (
            <ul className="mt-3 divide-y divide-amber-100 rounded-lg border border-amber-200 bg-amber-50">
              {suggested.map((f) => (
                <li key={f.id} className="flex items-center gap-2 px-3 py-2">
                  <p className="min-w-0 flex-1 text-slate-800">
                    “{f.heard}” <Icon name="chevronRight" className="inline size-3.5 text-slate-400" /> <b>{f.means}</b>
                    <span className="block text-xs text-amber-800">Suggested · corrected {times(f.seen)}</span>
                  </p>
                  <FixButtons id={f.id} status={f.status} />
                </li>
              ))}
            </ul>
          )}
          {active.length > 0 && (
            <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
              {active.map((f) => (
                <li key={f.id} className="flex items-center gap-2 px-3 py-2">
                  <p className="min-w-0 flex-1 text-slate-800">
                    “{f.heard}” <Icon name="chevronRight" className="inline size-3.5 text-slate-400" /> <b>{f.means}</b>
                  </p>
                  <FixButtons id={f.id} status={f.status} />
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 rounded-lg bg-slate-50 p-3">
            <AddFix />
          </div>
        </section>

        {/* 3. Names learned from corrections */}
        <section>
          <h3 className="font-semibold text-slate-900">Names it learned</h3>
          <p className="mt-0.5 text-xs text-slate-500">Each time you pick the right medicine or test for what it heard, it remembers. Forget any that are wrong.</p>
          {names.length === 0 ? (
            <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-slate-500">None yet. Correct a medicine in a prescription and it appears here.</p>
          ) : (
            <ul className="mt-3 max-h-80 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200">
              {names.map((n) => (
                <li key={n.id} className="flex items-center gap-2 px-3 py-1.5">
                  <p className="min-w-0 flex-1 break-words text-slate-800">
                    <span className="text-slate-500">{n.heardKey}</span> <Icon name="chevronRight" className="inline size-3.5 text-slate-400" /> <b>{n.name}</b>
                  </p>
                  <ForgetName id={n.id} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Card>
  );
}

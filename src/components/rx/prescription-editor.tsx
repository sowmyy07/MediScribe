"use client";
// The confirm screen: speak (or type) -> check every row -> Confirm & Print.
// Nothing is saved until the doctor confirms, and every medicine/test must be a catalogue item.
import { useRouter } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { savePrescription } from "@/app/actions";
import type { HistoryEntry } from "@/lib/patients";
import { applyDictation } from "@/lib/rx/apply";
import {
  type Confidence,
  type Draft,
  type DraftMedicine,
  type DraftTest,
  emptyMedicine,
  FOODS,
  FREQUENCIES,
  formatDose,
  newKey,
  type Option,
} from "@/lib/rx/draft";
import { Icon } from "@/components/ui/icons";
import { btnGhost, btnPrimary, btnSecondary, Card, CardHeader, input } from "@/components/ui/ui";
import { timeAgo } from "@/lib/format";
import { VitalsChips } from "@/components/vitals/vitals-chips";
import { Spinner } from "@/components/ui/loading";
import { Picker } from "./picker";
import { useRecorder } from "./use-recorder";

type Status = "idle" | "processing" | "saving";

const emptyDraft = (): Draft => ({ medicines: [], tests: [], reviewAfterDays: "", warnings: [], clinicalNotes: "" });
const cell =
  "rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm shadow-xs focus:border-brand focus:ring-2 focus:ring-brand/20 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400";

interface Props {
  patientId: string | null;
  history: HistoryEntry[];
  // "example": the Training page. Saves the corrected result as a training example instead of printing it.
  mode?: "patient" | "example";
  side?: ReactNode; // right-hand panel instead of previous visits
}

// Editing a field the reader filled from the doctor's habits makes it his own choice, so drop the "usual" mark.
const USUAL_FIELDS: Record<string, string> = { morning: "dose", noon: "dose", night: "dose", frequency: "dose", durationDays: "days", durationText: "days", food: "food" };

export function PrescriptionEditor({ patientId, history, mode = "patient", side }: Props) {
  const isExample = mode === "example";
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [transcript, setTranscript] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [openPicker, setOpenPicker] = useState<string | null>(null); // row key
  // What the last dictation's commands did ("Removed Dolo 650"), and the list before it, for Undo.
  const [notes, setNotes] = useState<string[]>([]);
  const [undoDraft, setUndoDraft] = useState<Draft | null>(null);
  // The text as speech-to-text gave it (or as last re-read). A doctor's edit of it teaches word fixes,
  // and each correction is counted once, however often "Read again" is pressed.
  const heardRef = useRef("");
  const draftRef = useRef(draft);
  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);
  const previous = history[0]; // newest first: what "continue same tablets" copies

  /**
   * A new dictation adds rows to what is already there, so the doctor can speak in pieces.
   * "replace" (Read text) starts from an empty list instead.
   */
  const applyDraft = useCallback(
    (d: Draft, replace = false) => {
      const before = draftRef.current;
      const { draft: next, notes: done } = applyDictation(replace ? emptyDraft() : before, d, previous);
      setDraft(next);
      setNotes(done);
      setUndoDraft(done.length ? before : null);
    },
    [previous],
  );

  const onAudio = useCallback(
    async (audio: Blob) => {
      setStatus("processing");
      setError(null);
      try {
        const res = await fetch("/api/transcribe", {
          method: "POST",
          headers: { "Content-Type": audio.type.split(";")[0] },
          body: audio,
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Could not read the recording");
        if (!data.transcript) throw new Error("No speech heard. Try again, a little closer to the mic.");
        setTranscript((t) => (t ? `${t}\n${data.transcript}` : data.transcript));
        heardRef.current = heardRef.current ? `${heardRef.current}\n${data.transcript}` : data.transcript;
        applyDraft(data.draft);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong");
      } finally {
        setStatus("idle");
      }
    },
    [applyDraft],
  );

  const rec = useRecorder(onAudio);

  // Space bar starts/stops the mic when the cursor is not in a text box.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.code !== "Space" || e.repeat || /INPUT|TEXTAREA|SELECT|BUTTON/.test(el.tagName)) return;
      e.preventDefault();
      if (status === "idle") rec.toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rec, status]);

  async function reparseText() {
    setStatus("processing");
    setError(null);
    try {
      const res = await fetch("/api/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: transcript, heard: heardRef.current || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not read the text");
      if (heardRef.current) heardRef.current = transcript;
      applyDraft(data.draft, true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setStatus("idle");
    }
  }

  const updateMed = (key: string, patch: Partial<DraftMedicine>) => {
    const edited = new Set(Object.keys(patch).map((f) => USUAL_FIELDS[f]));
    setDraft((d) => ({
      ...d,
      medicines: d.medicines.map((m) => (m.key === key ? { ...m, ...patch, usual: m.usual?.filter((u) => !edited.has(u)) } : m)),
    }));
  };
  const updateTest = (key: string, patch: Partial<DraftTest>) =>
    setDraft((d) => ({ ...d, tests: d.tests.map((t) => (t.key === key ? { ...t, ...patch } : t)) }));

  const problems = useMemo(() => {
    const list: string[] = [];
    for (const m of draft.medicines) {
      if (!m.drugId) list.push(`Choose the medicine for “${m.heard || "new row"}”`);
      else if (!m.frequency && !(Number(m.morning) + Number(m.noon) + Number(m.night) > 0))
        list.push(`Add a dose for ${m.drugName}`);
    }
    for (const t of draft.tests) if (!t.testId) list.push(`Choose the test for “${t.heard}”`);
    return list;
  }, [draft]);

  const canSave = status === "idle" && problems.length === 0 && (draft.medicines.length > 0 || draft.tests.length > 0);

  async function confirm() {
    setStatus("saving");
    setError(null);
    const res = await savePrescription({
      mode,
      patientId,
      transcript,
      reviewAfterDays: draft.reviewAfterDays,
      clinicalNotes: isExample ? "" : (draft.clinicalNotes ?? ""),
      medicines: draft.medicines.map(({ heard, drugId, drugName, form, morning, noon, night, frequency, quantity, durationDays, durationText, food }) => ({
        heard,
        drugId,
        drugName,
        form,
        morning,
        noon,
        night,
        frequency,
        quantity,
        durationDays,
        durationText,
        food,
      })),
      tests: draft.tests.map(({ heard, testId, testName }) => ({ heard, testId, testName })),
    });
    if ("error" in res) {
      setError(res.error);
      setStatus("idle");
      return;
    }
    if (isExample) {
      clearAll();
      setNotes(["Saved. The reader learned from this example."]);
      setStatus("idle");
      router.refresh(); // re-scores the examples on the Training page
      return;
    }
    router.push(`/prescriptions/${res.id}/print`);
  }

  function repeat(entry: HistoryEntry) {
    setDraft({
      medicines: entry.medicines.map((m) => ({ ...m, key: newKey() })),
      tests: entry.tests.map((t) => ({ ...t, key: newKey() })),
      reviewAfterDays: "",
      warnings: [],
      clinicalNotes: "",
    });
    setTranscript("");
    heardRef.current = "";
    setNotes([]);
    setUndoDraft(null);
  }

  function undo() {
    if (undoDraft) setDraft(undoDraft);
    setUndoDraft(null);
    setNotes([]);
  }

  function clearAll() {
    setNotes([]);
    setUndoDraft(null);
    setDraft(emptyDraft());
    setTranscript("");
    heardRef.current = "";
    setError(null);
  }

  const busy = status !== "idle";
  const hasRows = draft.medicines.length > 0 || draft.tests.length > 0;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-5">
        {/* Dictation */}
        <Card>
          <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={rec.toggle}
              disabled={busy}
              className={`relative flex size-20 shrink-0 items-center justify-center self-center rounded-full text-white shadow-lg transition focus-visible:ring-4 focus-visible:outline-none disabled:opacity-60 sm:self-auto ${
                rec.recording ? "bg-red-600 ring-8 ring-red-100 focus-visible:ring-red-200" : "bg-brand ring-8 ring-brand-soft hover:bg-brand-strong focus-visible:ring-brand-line"
              }`}
              aria-label={rec.recording ? "Stop recording" : "Start recording"}
            >
              {rec.recording && <span className="absolute inset-0 animate-ping rounded-full bg-red-500/30" />}
              {status === "processing" ? <Spinner className="relative size-8" label="Reading" /> : <Icon name={rec.recording ? "stop" : "mic"} className="relative size-8" />}
            </button>
            <div className="min-w-0 flex-1 text-center sm:text-left">
              {rec.recording ? (
                <>
                  <p className="text-lg font-semibold text-red-700">Listening… {rec.seconds}s</p>
                  <p className="text-sm text-slate-500">Speak naturally. Click the mic or press Space when done.</p>
                </>
              ) : status === "processing" ? (
                <>
                  <p className="text-lg font-semibold text-brand">Reading the prescription…</p>
                  <p className="text-sm text-slate-500">This takes a couple of seconds.</p>
                </>
              ) : (
                <>
                  <p className="text-lg font-semibold text-slate-900">{isExample ? "Speak an example prescription" : "Speak the prescription"}</p>
                  <p className="text-sm text-slate-500">
                    Click the mic or press <kbd className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-mono text-xs">Space</kbd>. Speak in
                    pieces if you like; each one adds to the list.
                  </p>
                </>
              )}
              {rec.error && <p className="mt-1 text-sm text-red-600">{rec.error}</p>}
              <div className="mt-3 flex flex-wrap justify-center gap-1.5 sm:justify-start">
                {EXAMPLES.map((e) => (
                  <span key={e} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600">
                    “{e}”
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 px-5 py-4">
            <label htmlFor="transcript" className="mb-1.5 flex items-center gap-1.5 text-xs font-medium tracking-wide text-slate-500 uppercase">
              <Icon name="keyboard" className="size-3.5" /> What was heard · or type here
              {draft.readBy === "ai" && (
                <span className="ml-auto flex items-center gap-1 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium tracking-normal text-brand normal-case">
                  <Icon name="spark" className="size-3" /> Read by AI
                </span>
              )}
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <textarea
                id="transcript"
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                rows={2}
                placeholder="e.g. Dolo 650 one zero one for 5 days after food, do CBC, review after 5 days"
                className={`${input} min-w-0 flex-1 resize-y`}
              />
              <div className="flex gap-2 sm:flex-col">
                <button type="button" onClick={reparseText} disabled={!transcript.trim() || busy} className={btnSecondary}>
                  {status === "processing" && <Spinner />} Read text
                </button>
                <button type="button" onClick={clearAll} disabled={busy} className={btnGhost}>
                  Clear all
                </button>
              </div>
            </div>
            {notes.length > 0 && (
              <div className="mt-3 flex items-start justify-between gap-3 rounded-lg border border-brand-line bg-brand-soft px-3 py-2 text-sm" role="status">
                <ul className="space-y-0.5">
                  {notes.map((n, i) => (
                    <li key={i} className={`flex items-start gap-1.5 ${/^(?:Not removed|There is no|Could not)/.test(n) ? "text-amber-800" : "text-slate-800"}`}>
                      <Icon name={/^(?:Not removed|There is no|Could not)/.test(n) ? "alert" : "check"} className="mt-0.5 size-3.5 shrink-0" />
                      {n}
                    </li>
                  ))}
                </ul>
                {undoDraft && (
                  <button type="button" onClick={undo} className={`${btnGhost} shrink-0 bg-white py-1 text-xs`}>
                    <Icon name="undo" className="size-3.5" /> Undo
                  </button>
                )}
              </div>
            )}
            {error && (
              <p className="mt-3 flex items-center gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                <Icon name="alert" className="size-4" /> {error}
              </p>
            )}
          </div>
        </Card>

        {/* Doctor's notes: the patient's current condition, written by the AI reader from the dictation */}
        {!isExample && (
          <Card>
            <CardHeader icon="edit" title="Doctor's notes" hint="Complaints, findings, impression and advice" />
            <div className="px-5 py-4">
              <textarea
                value={draft.clinicalNotes ?? ""}
                onChange={(e) => setDraft((d) => ({ ...d, clinicalNotes: e.target.value }))}
                rows={Math.min(8, Math.max(3, (draft.clinicalNotes ?? "").split("\n").length + 1))}
                maxLength={2000}
                placeholder={"e.g. C/o fever x 3 days\nImpression: viral fever\nAdvice: plenty of fluids"}
                className={`${input} w-full resize-y`}
                aria-label="Doctor's notes"
              />
              <p className="mt-1.5 text-xs text-slate-500">Filled from the dictation. Edit freely; printed on the prescription.</p>
            </div>
          </Card>
        )}

        {/* Medicines */}
        <Card>
          <CardHeader
            icon="pill"
            title="Medicines"
            hint={draft.medicines.length > 0 ? `${draft.medicines.length} on the list` : undefined}
            action={
              <button
                type="button"
                onClick={() => {
                  const m = emptyMedicine();
                  setDraft((d) => ({ ...d, medicines: [...d.medicines, m] }));
                  setOpenPicker(m.key);
                }}
                className={`${btnGhost} text-brand`}
              >
                <Icon name="plus" /> Add medicine
              </button>
            }
          />
          {draft.medicines.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-slate-500">No medicines yet. Speak them, or add one.</p>
          ) : (
            <ol className="space-y-3 p-4 sm:p-5">
              {draft.medicines.map((m, i) => {
                const chosen = Boolean(m.drugId);
                const summary = medSummary(m);
                return (
                  <li
                    key={m.key}
                    className={`rounded-xl border p-3 sm:p-4 ${chosen ? "border-slate-200 bg-slate-50/80" : "border-red-200 bg-red-50/60"}`}
                  >
                    {/* Name row */}
                    <div className="flex items-center gap-3">
                      <span
                        className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                          chosen ? "bg-brand text-white" : "bg-red-100 text-red-700"
                        }`}
                      >
                        {i + 1}
                      </span>
                      <div className="relative min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => setOpenPicker(m.key)}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2 text-left shadow-xs ${
                            chosen ? "border-slate-200 hover:border-slate-300" : "border-red-300 hover:border-red-400"
                          }`}
                        >
                          <span className="min-w-0 truncate">
                            {m.form && <span className="mr-1.5 text-[11px] font-semibold text-slate-400 uppercase">{m.form}</span>}
                            <span className="font-semibold text-slate-900">{m.drugName || "Choose medicine"}</span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1.5">
                            {m.usual && m.usual.length > 0 && (
                              <span className="rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 ring-1 ring-sky-600/20 ring-inset" title="Not said: filled from how this medicine is usually prescribed here">
                                usual {m.usual.join(", ")}
                              </span>
                            )}
                            <Badge confidence={chosen ? m.confidence : "not_found"} />
                          </span>
                        </button>
                        {openPicker === m.key && (
                          <Picker
                            kind="drug"
                            initialQuery={m.heard || m.drugName}
                            suggestions={m.candidates}
                            form={m.form}
                            onClose={() => setOpenPicker(null)}
                            onPick={(o: Option) => {
                              updateMed(m.key, { drugId: o.id, drugName: o.name, confidence: "exact" });
                              setOpenPicker(null);
                            }}
                          />
                        )}
                      </div>
                      {summary && <span className="hidden shrink-0 rounded-lg bg-white px-2.5 py-1 text-xs font-medium text-slate-600 ring-1 ring-slate-200 md:inline">{summary}</span>}
                      <button
                        type="button"
                        onClick={() => setDraft((d) => ({ ...d, medicines: d.medicines.filter((x) => x.key !== m.key) }))}
                        className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        aria-label={`Remove ${m.drugName || "medicine"}`}
                      >
                        <Icon name="trash" />
                      </button>
                    </div>

                    {/* Dose details, each group in its own white box */}
                    <div className="mt-3 flex flex-wrap gap-2 sm:pl-10">
                      <Field label="Dose" hint="M · N · N">
                        <div className="flex items-center gap-1">
                          {(["morning", "noon", "night"] as const).map((slot, k) => (
                            <div key={slot} className="flex items-center gap-1">
                              {k > 0 && <span className="text-slate-300">–</span>}
                              <input
                                value={m[slot]}
                                disabled={Boolean(m.frequency)}
                                onChange={(e) => updateMed(m.key, { [slot]: e.target.value.replace(/[^0-9.]/g, "") })}
                                placeholder="0"
                                aria-label={`${slot} dose`}
                                className={`${box} w-9 text-center font-semibold`}
                              />
                            </div>
                          ))}
                        </div>
                      </Field>
                      <Field label="Or">
                        <select value={m.frequency} onChange={(e) => updateMed(m.key, { frequency: e.target.value })} className={`${box} w-20`} aria-label="Frequency">
                          <option value="">—</option>
                          {FREQUENCIES.map((f) => (
                            <option key={f}>{f}</option>
                          ))}
                        </select>
                      </Field>
                      <Field label="Qty">
                        <input value={m.quantity} onChange={(e) => updateMed(m.key, { quantity: e.target.value })} placeholder="5 ml" className={`${box} w-16`} aria-label="Quantity" />
                      </Field>
                      <Field label="Duration">
                        <div className="flex items-center gap-2">
                          <div className="flex items-center gap-1">
                            <input
                              value={m.durationText ? "" : m.durationDays}
                              disabled={Boolean(m.durationText)}
                              onChange={(e) => updateMed(m.key, { durationDays: e.target.value.replace(/\D/g, "") })}
                              placeholder="—"
                              className={`${box} w-12 text-center`}
                              aria-label="Days"
                            />
                            <span className="text-xs text-slate-500">days</span>
                          </div>
                          <label className="flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-1 text-xs text-slate-600 hover:bg-slate-50" title="Continue until review">
                            <input
                              type="checkbox"
                              checked={Boolean(m.durationText)}
                              onChange={(e) => updateMed(m.key, { durationText: e.target.checked ? "continue" : "" })}
                              className="accent-brand"
                            />
                            Continue
                          </label>
                        </div>
                      </Field>
                      <Field label="Food" grow>
                        <select value={m.food} onChange={(e) => updateMed(m.key, { food: e.target.value })} className={`${box} w-full min-w-32`} aria-label="Food">
                          <option value="">—</option>
                          {Object.entries(FOODS).map(([v, label]) => (
                            <option key={v} value={v}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </Field>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </Card>

        {/* Tests + review */}
        <Card>
          <CardHeader icon="flask" title="Investigations" />
          <div className="flex flex-wrap items-center gap-2 px-5 py-4">
            {draft.tests.map((t) => (
              <div key={t.key} className="relative">
                <span
                  className={`flex items-center gap-1.5 rounded-full border py-1 pr-1.5 pl-3 text-sm ${
                    t.testId ? "border-slate-200 bg-slate-50" : "border-red-300 bg-red-50"
                  }`}
                >
                  <button type="button" onClick={() => setOpenPicker(t.key)} className="font-medium text-slate-800">
                    {t.testName}
                  </button>
                  {!t.testId && <Badge confidence="not_found" />}
                  <button
                    type="button"
                    onClick={() => setDraft((d) => ({ ...d, tests: d.tests.filter((x) => x.key !== t.key) }))}
                    className="rounded-full p-0.5 text-slate-400 hover:bg-white hover:text-red-600"
                    aria-label={`Remove ${t.testName}`}
                  >
                    <Icon name="x" className="size-3.5" />
                  </button>
                </span>
                {openPicker === t.key && (
                  <Picker
                    kind="test"
                    initialQuery={t.heard || t.testName}
                    suggestions={t.candidates}
                    onClose={() => setOpenPicker(null)}
                    onPick={(o) => {
                      updateTest(t.key, { testId: o.id, testName: o.name, confidence: "exact" });
                      setOpenPicker(null);
                    }}
                  />
                )}
              </div>
            ))}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenPicker("new-test")}
                className="flex items-center gap-1 rounded-full border border-dashed border-slate-300 px-3 py-1 text-sm font-medium text-brand hover:border-brand-line hover:bg-brand-soft"
              >
                <Icon name="plus" className="size-3.5" /> Add test
              </button>
              {openPicker === "new-test" && (
                <Picker
                  kind="test"
                  initialQuery=""
                  suggestions={[]}
                  onClose={() => setOpenPicker(null)}
                  onPick={(o) => {
                    setDraft((d) => ({
                      ...d,
                      tests: [...d.tests, { key: newKey(), heard: "", testId: o.id, testName: o.name, confidence: "exact", candidates: [] }],
                    }));
                    setOpenPicker(null);
                  }}
                />
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-5 py-3.5 text-sm">
            <Icon name="calendar" className="size-4 text-slate-400" />
            <span className="font-medium text-slate-700">Review after</span>
            <input
              value={draft.reviewAfterDays}
              onChange={(e) => setDraft((d) => ({ ...d, reviewAfterDays: e.target.value.replace(/\D/g, "") }))}
              placeholder="—"
              className={`${cell} w-16 text-center`}
              aria-label="Review after days"
            />
            <span className="text-slate-600">days</span>
            {draft.reviewAfterDays && <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600">{reviewDateLabel(Number(draft.reviewAfterDays))}</span>}
          </div>
        </Card>

        {/* Confirm */}
        <div className="sticky bottom-4 z-10">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-lg backdrop-blur">
            <div className="min-w-0 text-sm">
              {problems.length > 0 ? (
                <ul className="space-y-0.5 text-amber-800">
                  {problems.slice(0, 3).map((p) => (
                    <li key={p} className="flex items-start gap-1.5">
                      <Icon name="alert" className="mt-0.5 size-3.5 shrink-0" /> {p}
                    </li>
                  ))}
                  {problems.length > 3 && <li className="pl-5 text-amber-700">and {problems.length - 3} more</li>}
                </ul>
              ) : (
                <p className="text-slate-500">
                  {!hasRows
                    ? "Speak or add medicines and tests to begin."
                    : isExample
                      ? "Correct every row to what was meant, then save. The reader learns from it."
                      : "Check every row, then confirm. Nothing is saved before that."}
                </p>
              )}
            </div>
            <button type="button" onClick={confirm} disabled={!canSave} className={`${btnPrimary} px-6 py-2.5 text-base`}>
              {status === "saving" ? <Spinner className="size-5" /> : <Icon name={isExample ? "check" : "printer"} className="size-5" />}
              {status === "saving" ? "Saving…" : isExample ? "Save example" : "Confirm & Print"}
            </button>
          </div>
        </div>
      </div>

      <div className="xl:sticky xl:top-8 xl:self-start">{side ?? <HistoryPanel history={history} onRepeat={repeat} />}</div>
    </div>
  );
}

const EXAMPLES = ["A to Z NS morning 1 night 1 for 10 days", "Continue same tablets for 2 weeks", "Remove Dolo 650", "Do CBC", "Review after 5 days"];
// Inputs inside a medicine card's labelled field boxes.
const box =
  "rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm focus:border-brand focus:ring-2 focus:ring-brand/20 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400";

/** A labelled group of inputs on a medicine card. */
function Field({ label, hint, grow, children }: { label: string; hint?: string; grow?: boolean; children: ReactNode }) {
  return (
    <div className={`rounded-lg border border-slate-200 bg-white px-2.5 pt-1.5 pb-2 shadow-xs ${grow ? "min-w-36 flex-1" : ""}`}>
      <p className="mb-1 flex items-baseline gap-1.5 text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
        {label}
        {hint && <span className="font-normal tracking-normal text-slate-400 normal-case">{hint}</span>}
      </p>
      {children}
    </div>
  );
}

/** "1-0-1 · 5 days · After food", shown on the card so the doctor can read it at a glance. */
function medSummary(m: DraftMedicine): string {
  const dose = formatDose(m);
  const days = m.durationText ? "Continue" : m.durationDays ? `${m.durationDays} days` : "";
  return [m.quantity, dose, days, m.food && FOODS[m.food as keyof typeof FOODS]].filter(Boolean).join(" · ");
}

function Badge({ confidence }: { confidence: Confidence }) {
  const styles: Record<Confidence, [string, string]> = {
    exact: ["bg-emerald-50 text-emerald-700 ring-emerald-600/20", "✓"],
    high: ["bg-emerald-50 text-emerald-700 ring-emerald-600/20", "✓"],
    low: ["bg-amber-50 text-amber-800 ring-amber-600/20", "check"],
    not_found: ["bg-red-50 text-red-700 ring-red-600/20", "choose"],
  };
  const [cls, label] = styles[confidence];
  return <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${cls}`}>{label}</span>;
}

function reviewDateLabel(days: number) {
  const d = new Date(Date.now() + days * 86_400_000);
  return d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}

function HistoryPanel({ history, onRepeat }: { history: HistoryEntry[]; onRepeat: (e: HistoryEntry) => void }) {
  return (
    <Card>
      <CardHeader icon="history" title="Previous visits" hint={history.length ? `${history.length}` : undefined} />
      {history.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-slate-500">First visit. Nothing prescribed before.</p>
      ) : (
        <ol className="divide-y divide-slate-100">
          {history.map((h) => (
            <li key={h.id} className="px-5 py-3.5 text-sm">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-slate-900">
                    {new Date(h.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                  </p>
                  <p className="text-xs text-slate-500">{timeAgo(h.createdAt)}</p>
                </div>
                <span className="flex gap-1">
                  <button type="button" onClick={() => onRepeat(h)} className={`${btnGhost} py-1 text-xs text-brand`} title="Load this prescription again">
                    <Icon name="repeat" className="size-3.5" /> Repeat
                  </button>
                  <a href={`/prescriptions/${h.id}/print`} className={`${btnGhost} py-1 text-xs`} title="Print again">
                    <Icon name="printer" className="size-3.5" />
                  </a>
                </span>
              </div>
              {h.vitals && (
                <div className="mb-2">
                  <VitalsChips values={h.vitals} size="sm" />
                </div>
              )}
              <ul className="space-y-1">
                {h.medicines.map((m) => (
                  <li key={m.key} className="flex items-center justify-between gap-2">
                    <span className="truncate text-slate-700">{m.drugName}</span>
                    <span className="shrink-0 rounded bg-slate-100 px-1.5 font-mono text-xs text-slate-600">{formatDose(m)}</span>
                  </li>
                ))}
              </ul>
              {h.tests.length > 0 && (
                <p className="mt-2 flex items-start gap-1.5 text-xs text-slate-500">
                  <Icon name="flask" className="mt-px size-3.5 shrink-0" /> {h.tests.map((t) => t.testName).join(", ")}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

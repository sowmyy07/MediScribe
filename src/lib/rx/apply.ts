// Applies one dictation to the list on the confirm screen, in this order:
// 1) "continue same tablets ..." copies the last prescription, 2) new rows are added (a medicine already
// on the list is updated instead of added twice), 3) "remove X" takes rows off.
// Shared by the browser and tests; no server code here.
import { toSearchKey } from "../rx-parser/normalize";
import { type Draft, type DraftAction, type DraftMedicine, type DraftTest, newKey } from "./draft";

export interface PreviousRx {
  createdAt: Date | string;
  medicines: DraftMedicine[];
  tests: DraftTest[];
}

export interface Applied {
  draft: Draft;
  notes: string[]; // what the commands did, shown to the doctor ("Removed Dolo 650")
}

type RemoveAction = Extract<DraftAction, { kind: "remove" }>;
type Row = { key: string; heard: string; id: string | null; name: string };

const numbersIn = (s: string) => (s.match(/\d+/g) ?? []).join(" ");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Which rows a spoken name refers to. Checked from most to least certain:
 * same name / certain catalogue match, then a unique name start ("dolo" -> Dolo 650),
 * then a unique fuzzy match with the same strength. Several equally good rows = ambiguous.
 */
function findRows(rows: Row[], heard: string, sureId: string | undefined, ids: string[]) {
  const k = toSearchKey(heard);
  const exact = rows.filter((r) => toSearchKey(r.name) === k || toSearchKey(r.heard) === k || (sureId && r.id === sureId));
  if (exact.length) return { found: exact, ambiguous: [] };
  const byStart = rows.filter((r) => k.length >= 3 && toSearchKey(r.name).startsWith(k));
  if (byStart.length) return byStart.length === 1 ? { found: byStart, ambiguous: [] } : { found: [], ambiguous: byStart };
  const nums = numbersIn(heard);
  const byId = rows.filter((r) => r.id && ids.includes(r.id) && (!nums || nums === numbersIn(r.name)));
  return byId.length === 1 ? { found: byId, ambiguous: [] } : { found: [], ambiguous: byId };
}

const medRow = (m: DraftMedicine): Row => ({ key: m.key, heard: m.heard, id: m.drugId, name: m.drugName });
const testRow = (t: DraftTest): Row => ({ key: t.key, heard: t.heard, id: t.testId, name: t.testName });

export function applyDictation(base: Draft, dictated: Draft, previous?: PreviousRx): Applied {
  const medicines = [...base.medicines];
  const tests = [...base.tests];
  const notes: string[] = [];
  const actions = dictated.actions ?? [];
  const hasMed = (id: string | null) => id !== null && medicines.some((m) => m.drugId === id);
  const hasTest = (id: string | null) => id !== null && tests.some((t) => t.testId === id);

  for (const a of actions) {
    if (a.kind !== "repeat") continue;
    if (!previous) {
      notes.push("There is no previous prescription to continue");
      continue;
    }
    const copied = previous.medicines
      .filter((m) => !hasMed(m.drugId))
      .map((m) => ({
        ...m,
        key: newKey(),
        ...(a.durationDays ? { durationDays: a.durationDays, durationText: "" } : {}),
        ...(a.durationText ? { durationText: a.durationText } : {}),
      }));
    medicines.push(...copied);
    let what = plural(copied.length, "medicine");
    if (a.scope === "all") {
      const copiedTests = previous.tests.filter((t) => !hasTest(t.testId)).map((t) => ({ ...t, key: newKey() }));
      tests.push(...copiedTests);
      what += ` and ${plural(copiedTests.length, "test")}`;
    }
    const from = new Date(previous.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
    const span = a.durationDays ? ` for ${a.durationDays} days` : a.durationText ? " (continue)" : "";
    notes.push(`Continued ${what} from ${from}${span}`);
  }

  for (const m of dictated.medicines) {
    const i = m.drugId ? medicines.findIndex((x) => x.drugId === m.drugId) : -1;
    if (i >= 0) {
      medicines[i] = { ...m, key: medicines[i].key };
      notes.push(`Updated ${m.drugName}`);
    } else medicines.push(m);
  }
  for (const t of dictated.tests) if (!hasTest(t.testId)) tests.push(t);

  for (const a of actions) {
    if (a.kind !== "remove") continue;
    const r = removeRows(a, medicines, tests);
    medicines.splice(0, medicines.length, ...r.medicines);
    tests.splice(0, tests.length, ...r.tests);
    notes.push(r.note);
  }
  // Parser warnings the rows do not already show (a missing dose shows on its row).
  notes.push(...dictated.warnings.filter((w) => !w.startsWith("No dose")));

  return {
    draft: {
      medicines,
      tests,
      reviewAfterDays: dictated.reviewAfterDays || base.reviewAfterDays,
      warnings: dictated.warnings,
      // Speaking in pieces adds to the notes, like it adds rows.
      clinicalNotes: [base.clinicalNotes, dictated.clinicalNotes].filter((n) => n?.trim()).join("\n"),
      readBy: dictated.readBy,
    },
    notes,
  };
}

function removeRows(a: RemoveAction, medicines: DraftMedicine[], tests: DraftTest[]) {
  const meds = findRows(medicines.map(medRow), a.heard, a.sureDrugId, a.drugIds);
  const tsts = findRows(tests.map(testRow), a.heard, a.sureTestId, a.testIds);
  const gone = [...meds.found, ...tsts.found];
  if (gone.length) {
    const keys = new Set(gone.map((r) => r.key));
    return {
      medicines: medicines.filter((m) => !keys.has(m.key)),
      tests: tests.filter((t) => !keys.has(t.key)),
      note: `Removed ${gone.map((r) => r.name).join(", ")}`,
    };
  }
  const unsure = [...meds.ambiguous, ...tsts.ambiguous];
  const note = unsure.length
    ? `Not removed: say which "${a.heard}" — ${unsure.map((r) => r.name).join(" or ")}`
    : `Not removed: "${a.heard}" is not on the list`;
  return { medicines, tests, note };
}

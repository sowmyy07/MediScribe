// Word fixes for speech-to-text: "when it hears X, the doctor means Y".
// applyFixes() runs on every dictation before it is read; wordFixes() spots candidate fixes by comparing
// what was heard with what the doctor corrected it to. Pure functions (tested in fixes.test.ts).

export interface WordFix {
  heard: string; // lower case, single spaces
  means: string;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Lower case, single spaces, no punctuation at the ends: how a fix's "heard" side is stored. */
export const fixKey = (s: string) =>
  s
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[,.;:!?"']+|[,.;:!?"']+$/g, "");

/** Replaces each fix's heard words (whole words, any case) in one pass, longest first. */
export function applyFixes(text: string, fixes: WordFix[]): string {
  const usable = fixes.filter((f) => f.heard && f.means);
  if (!usable.length || !text) return text;
  const byHeard = new Map(usable.map((f) => [f.heard, f.means]));
  const alts = [...byHeard.keys()].sort((a, b) => b.length - a.length).map((h) => h.split(" ").map(escape).join("\\s+"));
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(${alts.join("|")})(?![\\p{L}\\p{N}])`, "giu");
  return text.replace(re, (m) => byHeard.get(fixKey(m)) ?? m);
}

// Words whose change is the doctor changing the prescription, not correcting a mishearing:
// "after food" -> "before food" or "5 days" -> "7 days" must never become a fix.
const CONTENT_WORDS = new Set(
  (
    "after before empty with without food meal meals stomach morning noon afternoon evening night bedtime " +
    "once twice thrice daily day days week weeks month months year years hour hours od bd tds qid sos hs stat " +
    "tab tablet tablets cap capsule capsules syrup injection inj drops drop cream ointment gel ml mg mcg g gm unit units " +
    "and or not no to for of in at a an the then also add remove stop continue repeat review follow up followup " +
    "half quarter one two three four five six seven eight nine ten eleven twelve fifteen twenty thirty"
  ).split(" "),
);
const isNumber = (w: string) => /^[\d.\/½¼-]+$/.test(w);
const isContent = (w: string) => isNumber(w) || CONTENT_WORDS.has(w);

const MAX_TOKENS = 400; // longer texts are not compared (a whole rewrite, not a correction)
const MAX_SPAN = 3; // a fix is at most 3 words on each side
const MAX_CHANGES = 3; // more changes than this is a rewrite, not a few corrections

const words = (s: string) => s.split(/\s+/).filter(Boolean);
const key = (w: string) => fixKey(w);

/** Small word replacements between what was heard and what the doctor corrected it to. */
export function wordFixes(heard: string, edited: string): WordFix[] {
  const a = words(heard);
  const b = words(edited);
  if (!a.length || !b.length || a.length > MAX_TOKENS || b.length > MAX_TOKENS) return [];
  const ka = a.map(key);
  const kb = b.map(key);

  // Longest common subsequence of words, then walk it to find the replaced stretches.
  const n = a.length;
  const m = b.length;
  const lcs = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) lcs[i][j] = ka[i] === kb[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  }
  const hunks: { from: string[]; to: string[] }[] = [];
  let cur: { from: string[]; to: string[] } | null = null;
  let i = 0;
  let j = 0;
  const close = () => {
    if (cur && (cur.from.length || cur.to.length)) hunks.push(cur);
    cur = null;
  };
  while (i < n || j < m) {
    if (i < n && j < m && ka[i] === kb[j]) {
      close();
      i++;
      j++;
    } else if (j < m && (i === n || lcs[i][j + 1] >= lcs[i + 1][j])) {
      (cur ??= { from: [], to: [] }).to.push(b[j++]);
    } else {
      (cur ??= { from: [], to: [] }).from.push(a[i++]);
    }
  }
  close();
  if (hunks.length > MAX_CHANGES) return [];

  const out: WordFix[] = [];
  for (const h of hunks) {
    if (!h.from.length || !h.to.length || h.from.length > MAX_SPAN || h.to.length > MAX_SPAN) continue; // added or removed words
    const fromKeys = h.from.map(key).filter(Boolean);
    const toKeys = h.to.map(key).filter(Boolean);
    if (!fromKeys.length || !toKeys.length) continue;
    if (fromKeys.every(isContent) && toKeys.every(isContent)) continue; // the doctor changed the dose or timing
    const heardText = fromKeys.join(" ");
    const means = h.to.join(" ").replace(/^[,.;:!?"']+|[,.;:!?"']+$/g, "");
    if (heardText.replace(/\s/g, "").length < 2) continue;
    // Applying the fix twice must change nothing ("dolo" -> "dolo 650" would keep growing).
    if (new RegExp(`(?<![\\p{L}\\p{N}])${heardText.split(" ").map(escape).join("\\s+")}(?![\\p{L}\\p{N}])`, "iu").test(means)) continue;
    out.push({ heard: heardText, means });
  }
  return out;
}

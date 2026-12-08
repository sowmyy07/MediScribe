// Rule-based prescription parser: dictated text -> medicines, tests and review date.
// No AI: every rule is a regex we can read and test. Drug/test names are matched to the
// database separately (see matcher.ts); this file only finds where each name and dose is.

import { normalizeText } from "./normalize";
import type { DosePattern, FoodTiming, ParsedCommand, ParsedMedicine, ParsedPrescription, ParsedTest } from "./types";

const NUM = String.raw`\d+(?:\.\d+)?`;
const SLOT = String.raw`(?:0|1|2|3|0\.5|1\.5)`;
const TIME = "morning|afternoon|noon|evening|night";
const UNIT_WORD = String.raw`(?:\s+(?:tabs?|tablets?|caps?|capsules?))?`;

// Dose phrases. Kept as sources so they can be used both to read a dose and to find where one ends.
const DURATION_SRC = String.raw`(?:\bfor\s+|\bx\s*)?\b(${NUM})\s*(days?|weeks?|months?)\b`;
const CONTINUE_SRC = String.raw`\b(?:to continue|continue|long term|till review)\b`;
const QUANTITY_SRC = String.raw`\b(${NUM})\s*(ml|puffs?|drops|units?)\b`;
const TIMES_SRC = String.raw`\b([1-4])\s*times(?:\s+(?:a day|daily|per day))?\b`;
// "1-0-1" or "1 0 1" (each slot 0, 0.5, 1, 1.5, 2 or 3; never part of a longer number like 650)
const TRIPLE_SRC = String.raw`(?<![\d.])(${SLOT})\s*[-\s]\s*(${SLOT})\s*[-\s]\s*(${SLOT})(?![\d.])`;
// "morning 1", "1 morning", "half tablet at night". Counts are SLOT values so "Dolo 650 night" is never 650 tablets.
const TIME_SRC = String.raw`(?:(?<![\d.])(${SLOT})${UNIT_WORD}\s*(?:in the |at )?\b(${TIME})\b)|(?:\b(${TIME})\b(?:\s+(${SLOT})(?![\d.]))?${UNIT_WORD})`;

const FORMS: [RegExp, string][] = [
  [/\b(?:tab|tabs|tablet|tablets)\b/, "tab"],
  [/\b(?:cap|caps|capsule|capsules)\b/, "cap"],
  [/\b(?:syp|syrup|suspension)\b/, "syrup"],
  [/\b(?:inj|injection)\b/, "inj"],
  [/\b(?:iv|i v|intravenous|infusion|drip)\b/, "iv"],
  [/\b(?:oint|ointment)\b/, "oint"],
  [/\bcream\b/, "cream"],
  [/\bgel\b/, "gel"],
  [/\b(?:drops|drop)\b(?!\s*\d)/, "drops"],
  [/\binhaler\b/, "inhaler"],
  [/\bsachets?\b/, "sachet"],
  [/\blotion\b/, "lotion"],
];

// Frequency words that fill the morning-noon-night pattern.
const FREQUENCIES: [RegExp, DosePattern | string][] = [
  [/\b(?:od|once (?:a day|daily))\b/, { morning: 1, noon: 0, night: 0 }],
  [/\b(?:bd|bid|twice (?:a day|daily)|twice)\b/, { morning: 1, noon: 0, night: 1 }],
  [/\b(?:tds|tid|thrice (?:a day|daily)|thrice)\b/, { morning: 1, noon: 1, night: 1 }],
  [/\b(?:qid|qds)\b/, "QID"],
  [/\b(?:hs|at bedtime|bedtime)\b/, { morning: 0, noon: 0, night: 1 }],
  [/\b(?:sos|prn|as needed|when needed|if needed|when required|if required)\b/, "SOS"],
  [/\bstat\b/, "STAT"],
  [/\b(?:once a week|weekly)\b/, "WEEKLY"],
];

const FOODS: [RegExp, FoodTiming][] = [
  [/\b(?:before (?:food|meals?|breakfast|lunch|dinner)|ac)\b/, "before_food"],
  [/\b(?:after (?:food|meals?|breakfast|lunch|dinner)|pc)\b/, "after_food"],
  [/\bempty stomach\b/, "empty_stomach"],
  [/\bwith (?:food|meals?|milk)\b/, "with_food"],
];

// "do", "get", "check" ... open a test request: "do CBC", "get LFT done".
const TEST_VERBS = "do|get|go for|send for|order|check|advise|advised";
const TEST_START = new RegExp(
  String.raw`^(?:(?:please|kindly)\s+)?(?:tests?|investigations?|labs?|lab tests?|blood tests?|blood investigations?|${TEST_VERBS})\b(?:\s+(?:for|a|an|the)\b)?\s*`,
);
// English words around a test name that are not part of it: "do CBC test", "get LFT done please".
const TEST_EDGE = new RegExp(
  String.raw`^(?:please|kindly|also|the|a|an|for|${TEST_VERBS}|tests?(?: for)?)\s+|\s+(?:tests?|done|please|also|today|urgently|immediately|once|reports?)$`,
);
const TEST_WORDS = /\b(?:scan|x-ray|usg|ultrasound|ct|mri|ecg|echo|cbc|esr|lft|rft|kft|tsh|hba1c|lipid profile|urine routine)\b/;
const REVIEW_WORDS = String.raw`(?:review|follow[ -]?up|come back|revisit)`;
const REVIEW = new RegExp(String.raw`\b${REVIEW_WORDS}\b(?:\s+(?:after|in))?\s+(${NUM})\s*(days?|weeks?|months?)`);
// A review phrase whose number could not be read ("follow-up after soon"): never a test or medicine.
const REVIEW_LEFTOVER = new RegExp(String.raw`^(?:and\s+)?${REVIEW_WORDS}\b`);
// Connector words left around a drug name after its dose words are removed.
const EDGE_FILLERS = /^(?:and|add|take|give|start|also|then|plus|with|daily|the)\s+|\s+(?:and|daily|each|every day|everyday|per day|times|in the|at|for|to be taken|tab|tablet)$/;

function toDays(n: number, unit: string): number {
  if (unit.startsWith("week")) return n * 7;
  if (unit.startsWith("month")) return n * 30;
  return n;
}

/** Splits on commas, full stops (not decimals), semicolons, new lines and "next". */
function splitSegments(text: string): string[] {
  return text
    .split(/[,;\n]|\.(?!\d)|\bnext\b/)
    .map((s) => s.trim())
    .filter(Boolean);
}

interface Extracted {
  med: Omit<ParsedMedicine, "drugText" | "source">;
  rest: string; // text left after removing dose/duration/food/form words
}

/** Pulls every dose-related phrase out of a segment; what is left is the drug name. */
function extractDoseParts(segment: string): Extracted {
  const med: Extracted["med"] = {};
  let rest = ` ${segment} `;
  const cut = (re: RegExp, fn: (m: RegExpMatchArray) => void) => {
    const m = rest.match(re);
    if (m) {
      fn(m);
      rest = rest.replace(re, " ");
    }
    return m;
  };

  // Duration: "for 10 days", "x 5 days", "1 week"
  cut(new RegExp(DURATION_SRC), (m) => {
    med.durationDays = toDays(Number(m[1]), m[2]);
  });
  cut(new RegExp(CONTINUE_SRC), () => {
    med.durationText = "continue";
  });

  // Quantity for syrups, inhalers etc: "5 ml", "2 puffs"
  cut(new RegExp(QUANTITY_SRC), (m) => {
    med.quantity = `${m[1]} ${m[2]}`;
  });

  // "N times a day"
  cut(new RegExp(TIMES_SRC), (m) => {
    const n = Number(m[1]);
    if (n === 4) med.frequency = "QID";
    else med.dose = { morning: 1, noon: n === 3 ? 1 : 0, night: n >= 2 ? 1 : 0 };
  });

  if (!med.dose) {
    cut(new RegExp(TRIPLE_SRC), (m) => {
      med.dose = { morning: Number(m[1]), noon: Number(m[2]), night: Number(m[3]) };
    });
  }

  // "morning 1 night 1", "1 morning 1 night", "half tablet at night"
  if (!med.dose) {
    const timeRe = new RegExp(TIME_SRC, "g");
    const dose: DosePattern = { morning: 0, noon: 0, night: 0 };
    let found = false;
    rest = rest.replace(timeRe, (_all, numBefore, timeA, timeB, numAfter) => {
      const time: string = timeA ?? timeB;
      const count = Number(numBefore ?? numAfter ?? 1);
      if (time === "morning") dose.morning = count;
      else if (time === "afternoon" || time === "noon") dose.noon = count;
      else dose.night = count; // evening and night share the last slot
      found = true;
      return " ";
    });
    if (found) med.dose = dose;
  }

  // OD / BD / TDS / HS / SOS ...
  for (const [re, value] of FREQUENCIES) {
    cut(re, () => {
      if (typeof value === "string") med.frequency = value;
      else if (!med.dose) med.dose = value;
    });
  }

  for (const [re, food] of FOODS) {
    if (cut(re, () => (med.food = food))) break;
  }

  for (const [re, form] of FORMS) {
    if (cut(re, () => (med.form = form))) break;
  }

  // Trim leftover connector words from both ends, repeatedly.
  let name = rest.replace(/\s+/g, " ").trim();
  let prev = "";
  while (prev !== name) {
    prev = name;
    name = name.replace(EDGE_FILLERS, "").trim();
  }
  return { med, rest: name === "and" ? "" : name };
}

const DOSE_BOUNDARIES = [DURATION_SRC, CONTINUE_SRC, QUANTITY_SRC, TIMES_SRC, TRIPLE_SRC, TIME_SRC]
  .map((src) => new RegExp(src, "g"))
  .concat([...FREQUENCIES, ...FOODS].map(([re]) => new RegExp(re.source, "g")));
const ONLY_FILLERS = /^(?:\s|and|then|also|plus|with|take|give)*$/;

/**
 * Splits "dolo 650 1-0-1 pan 40 od before food" into one piece per medicine, for speech that
 * comes back without commas: a name that appears after a dose phrase starts a new medicine.
 */
function splitByDosePhrases(segment: string): string[] {
  const spans: [number, number][] = [];
  for (const re of DOSE_BOUNDARIES) {
    for (const m of segment.matchAll(re)) spans.push([m.index, m.index + m[0].length]);
  }
  if (!spans.length) return [segment];
  spans.sort((a, b) => a[0] - b[0]);

  const pieces: string[] = [];
  let current = "";
  let currentHasDose = false;
  let pos = 0;
  const addText = (text: string) => {
    if (currentHasDose && !ONLY_FILLERS.test(text)) {
      pieces.push(current);
      current = "";
      currentHasDose = false;
    }
    current += text;
  };
  for (const [start, end] of spans) {
    if (end <= pos) continue; // overlaps a phrase already taken
    addText(segment.slice(pos, Math.max(start, pos)));
    current += segment.slice(Math.max(start, pos), end);
    currentHasDose = true;
    pos = end;
  }
  addText(segment.slice(pos));
  pieces.push(current);
  return pieces.map((p) => p.trim()).filter(Boolean);
}

function hasDoseInfo(m: Extracted["med"]): boolean {
  return Boolean(m.dose || m.frequency || m.durationDays || m.durationText || m.food || m.quantity);
}

/** Trims a filler pattern from both ends until nothing more comes off. */
function trimEdges(text: string, edges: RegExp): string {
  let out = text.trim();
  let prev = "";
  while (prev !== out) {
    prev = out;
    out = out.replace(edges, "").trim();
  }
  return out;
}

function splitTests(segment: string): ParsedTest[] {
  return segment
    .replace(TEST_START, "")
    .split(/\band\b|[+&/]/)
    .map((s) => trimEdges(s, TEST_EDGE))
    .filter((s) => s && !/^(?:tests?|done|please)$/.test(s))
    .map((testText) => ({ testText, source: segment }));
}

// ---------- commands about the list itself ----------

const REMOVE_VERBS = "remove|delete|discontinue|stop|cancel|omit|take off|strike off|strike out";
const REMOVE = new RegExp(
  String.raw`^(?:(?:please|also|and|then)\s+)?(?:${REMOVE_VERBS})\s+(?:the\s+)?(.+?)(?:\s+(?:from|in|on) (?:the )?(?:list|prescription))?$`,
);
const REPEAT_TARGET = "tablets?|medicines?|medications?|meds|drugs?|prescription|treatment|everything";
// "continue same tablets ...", "repeat the previous prescription", "same medicines for 10 days", "continue the same"
const REPEAT = new RegExp(
  String.raw`^(?:(?:please|and|then)\s+)?(?:(?:continue|repeat|give|keep)\s+)?(?:with\s+)?(?:(?:the|all|same|previous|last|old|above|those|these)\s+)*?` +
    String.raw`(?:(?:same|previous|last|old|above)\s+(?:${REPEAT_TARGET})\b|(?:${REPEAT_TARGET})\b|same\b)(.*)$`,
);
const REPEAT_START = /^(?:(?:please|and|then)\s+)?(?:continue|repeat|same|give same|keep same)\b/;
// "... except Dolo 650" inside a repeat removes that one
const EXCEPT = /\b(?:except|without|but not|but remove|but stop|other than|apart from)\b/;

/** "remove dolo 650 and pan 40" -> two remove commands; forms and dose words are dropped. */
function removeCommands(list: string, source: string): ParsedCommand[] {
  return list
    .split(/\band\b|[+&/]/)
    .map((s) => extractDoseParts(s).rest)
    .filter(Boolean)
    .map((text) => ({ kind: "remove" as const, text, source }));
}

function readCommands(segment: string): ParsedCommand[] | null {
  const remove = segment.match(REMOVE);
  if (remove) return removeCommands(remove[1], segment);

  if (!REPEAT_START.test(segment)) return null;
  const repeat = segment.match(REPEAT);
  if (!repeat) return null;
  let rest = repeat[1];
  const commands: ParsedCommand[] = [];
  const except = rest.match(EXCEPT);
  if (except?.index !== undefined) {
    commands.push(...removeCommands(rest.slice(except.index + except[0].length), segment));
    rest = rest.slice(0, except.index);
  }
  const scope = /\b(?:prescription|treatment|everything)\b/.test(segment) ? "all" : "medicines";
  const cmd: ParsedCommand = { kind: "repeat", scope, source: segment };
  const duration = rest.match(new RegExp(DURATION_SRC));
  if (duration) cmd.durationDays = toDays(Number(duration[1]), duration[2]);
  else if (new RegExp(CONTINUE_SRC).test(rest)) cmd.durationText = "continue";
  // The repeat goes first so the removes apply to the copied rows.
  return [cmd, ...commands];
}

export function parsePrescription(transcript: string): ParsedPrescription {
  const result: ParsedPrescription = { medicines: [], tests: [], commands: [], warnings: [] };
  let text = normalizeText(transcript);

  // Review date can appear anywhere; take it out first so "5 days" is not read as a duration.
  const review = text.match(REVIEW);
  if (review) {
    result.reviewAfterDays = toDays(Number(review[1]), review[2]);
    text = text.replace(REVIEW, " ");
  }

  // Speech often has no punctuation: "... sos tests cbc esr". Start a new piece at the word "tests".
  text = text.replace(/\s(?=(?:tests?|investigations?|lab tests?|blood tests?)\b)/g, ", ");
  text = text.replace(new RegExp(String.raw`(?<!\btill)\s(?:and\s+)?(?=${REVIEW_WORDS}\b)`, "g"), ", ");
  // Same for commands and test requests said mid-sentence: "... remove dolo 650", "... do cbc", "... add pan 40".
  text = text.replace(
    new RegExp(String.raw`(?<!\b(?:please|kindly))\s((?:please|kindly)\s+)?(?=(?:${REMOVE_VERBS}|add|do|get|go for|send for)\s)`, "g"),
    ", $1",
  );
  text = text.replace(/\s(?=(?:continue|repeat)\s+(?:with\s+)?(?:the\s+|all\s+)?(?:same|previous|last|old)\b)/g, ", ");

  let inTests = false;
  for (const segment of splitSegments(text)) {
    if (REVIEW_LEFTOVER.test(segment)) {
      result.warnings.push(`Could not read the review date in "${segment}"`);
      continue;
    }
    const commands = readCommands(segment);
    if (commands) {
      result.commands.push(...commands);
      inTests = false;
      continue;
    }
    const startsTests = TEST_START.test(segment);
    const { med, rest } = extractDoseParts(segment);

    // A segment with dose words (or a form like "tab") is a medicine, and ends a test list.
    const looksLikeMedicine = hasDoseInfo(med) || Boolean(med.form);
    if (startsTests || (!looksLikeMedicine && (inTests || TEST_WORDS.test(segment)))) {
      inTests = true;
      result.tests.push(...splitTests(segment));
      continue;
    }
    inTests = false;

    for (const piece of rest ? splitByDosePhrases(segment) : [segment]) {
      const part = piece === segment ? { med, rest } : extractDoseParts(piece);
      const last = result.medicines[result.medicines.length - 1];
      if (!part.rest && last) {
        // Only dose words, e.g. "night 1" after "Dolo 650 morning 1": belongs to the previous medicine.
        mergeInto(last, part.med, piece);
        continue;
      }
      if (!part.rest) continue;
      result.medicines.push({ drugText: part.rest, ...part.med, source: piece });
    }
  }

  for (const m of result.medicines) {
    if (!m.dose && !m.frequency) result.warnings.push(`No dose given for "${m.drugText}"`);
  }
  return result;
}

function mergeInto(target: ParsedMedicine, extra: Extracted["med"], segment: string) {
  if (extra.dose) {
    const d = target.dose ?? { morning: 0, noon: 0, night: 0 };
    target.dose = {
      morning: extra.dose.morning || d.morning,
      noon: extra.dose.noon || d.noon,
      night: extra.dose.night || d.night,
    };
  }
  target.frequency ??= extra.frequency;
  target.quantity ??= extra.quantity;
  target.durationDays ??= extra.durationDays;
  target.durationText ??= extra.durationText;
  target.food ??= extra.food;
  target.form ??= extra.form;
  target.source = `${target.source}, ${segment}`;
}

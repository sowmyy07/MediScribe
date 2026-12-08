// Turns raw speech-to-text output into a predictable lowercase form the parser can read.

const NUMBER_WORDS: Record<string, string> = {
  zero: "0",
  nil: "0",
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
  eleven: "11",
  twelve: "12",
  thirteen: "13",
  fourteen: "14",
  fifteen: "15",
  sixteen: "16",
  seventeen: "17",
  eighteen: "18",
  nineteen: "19",
  twenty: "20",
  thirty: "30",
  forty: "40",
  fifty: "50",
  sixty: "60",
  seventy: "70",
  eighty: "80",
  ninety: "90",
  hundred: "100",
  half: "0.5",
};

const NUMBER_WORD_RE = new RegExp(`\\b(${Object.keys(NUMBER_WORDS).join("|")})\\b`, "g");
const UNIT = "one|two|three|four|five|six|seven|eight|nine";
const TENS = "twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety";
const NOT_DURATION = String.raw`(?!\s*(?:days?|weeks?|months?)\b)`;
const SLOT_WORD = "zero|one|two|three|half";
// True when the next words are exactly two dose digits: the unit before them starts a "1 0 1" dose.
const STARTS_DOSE = String.raw`(?!\s(?:${SLOT_WORD})\s(?:${SLOT_WORD})\b(?!\s(?:${SLOT_WORD})\b))`;
const n = (w?: string) => (w ? Number(NUMBER_WORDS[w]) : 0);

/**
 * Joins spoken strengths while they are still words, so digits the doctor typed are never merged:
 * "six fifty" -> 650, "six twenty five" -> 625, "two hundred" -> 200, "twenty five" -> 25.
 */
function joinSpokenNumbers(t: string): string {
  t = t.replace(
    new RegExp(String.raw`\b(${UNIT}) hundred(?: and)?(?: (${TENS})(?: (${UNIT}))?| (${UNIT}))?\b`, "g"),
    (_m, h, tens, unit, onlyUnit) => String(n(h) * 100 + n(tens) + n(unit) + n(onlyUnit)),
  );
  t = t.replace(
    // "six fifty one zero one" -> 650 + dose 1-0-1; "six twenty five one zero one" -> 625 + dose 1-0-1
    new RegExp(String.raw`\b(${UNIT}) (${TENS})(?: (${UNIT})\b${STARTS_DOSE})?\b${NOT_DURATION}`, "g"),
    (_m, h, tens, unit) => String(n(h) * 100 + n(tens) + n(unit)),
  );
  // "twenty five" -> 25, but "forty one zero zero" -> 40 + dose 1-0-0
  return t.replace(new RegExp(String.raw`\b(${TENS}) (${UNIT})\b${STARTS_DOSE}`, "g"), (_m, tens, unit) =>
    String(n(tens) + n(unit)),
  );
}

export function normalizeText(raw: string): string {
  let t = raw.toLowerCase();
  t = t.replace(/[–—]/g, "-"); // en/em dash -> hyphen
  t = t.replace(/\bx[\s-]?rays?\b/g, "x-ray");
  // Speech-to-text hears "five days" as "Fridays": "follow-up after Fridays" -> "after 5 days".
  t = t.replace(/\b(after|in|for|x) fridays\b/g, "$1 5 days");
  // "for a week", "for another week" -> "for 1 week"; "twice a day" is left alone (a frequency, not a duration).
  t = t.replace(/\b(for|in|after) (?:a|an|another|one more) (week|month|day)\b/g, "$1 1 $2");
  t = t.replace(/\bs\.?\s?o\.?\s?s\b/g, "sos"); // "S O S" / "s.o.s"
  t = t.replace(/[^a-z0-9.,;\-+&/\s]/g, " "); // drop other punctuation
  t = t.replace(/\s+/g, " ");
  t = joinSpokenNumbers(t);
  t = t.replace(NUMBER_WORD_RE, (w) => NUMBER_WORDS[w]);
  return t.trim();
}

/** Lowercase letters and digits only. Used as the database search key: "A to Z NS" -> "atozns". */
export function toSearchKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

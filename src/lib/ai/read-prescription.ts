// The AI reader: one Claude call turns a dictation into medicines, tests, review date and the doctor's notes.
// Only the dictated text and the clinic's medicine/test list are sent: never the patient's name, phone or ID.
// Returns null on any problem (no key, timeout, refusal, bad answer), and the caller uses the rule-based parser.
import "server-only";
import { recordUsage } from "@/lib/billing/usage";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import type { ParsedPrescription } from "@/lib/rx-parser/types";
import { aiPrescriptionSchema, toParsed } from "./prescription-schema";

const MODEL = process.env.AI_MODEL || "claude-opus-5-5";
const TIMEOUT_MS = 20_000; // the doctor is waiting; past this the rule-based parser answers instead

export const aiEnabled = () => Boolean(process.env.ANTHROPIC_API_KEY);

let client: Anthropic | null = null;
const getClient = () => (client ??= new Anthropic({ timeout: TIMEOUT_MS, maxRetries: 1 }));

const INSTRUCTIONS = `You read what an Indian doctor dictated for one patient's prescription and fill in the prescription.
The text comes from speech-to-text, so words may be misheard (for example "bede" for BD, "tea ds" for TDS, a brand name split or misspelt). Indian English, and the odd Tamil or Hindi word, are normal.

Medicines
- Use the exact name from the clinic's medicine list when the spoken name clearly means it (sounds alike, misspelt, said with or without its strength). If it is not on the list, write the name as heard. Never add a medicine that was not dictated.
- A name may end in a number (Glycomet GP 1, Dolo 650, Telma 40): keep that number in the name, then read the dose that follows ("Glycomet GP 1 1-0-1" is Glycomet GP 1 at 1-0-1).
- Dose as morning / noon / night counts: "1-0-1" or "one zero one" = 1,0,1. OD / once daily = 1,0,0. BD / twice a day = 1,0,1. TDS / thrice daily = 1,1,1. HS / at bedtime = 0,0,1. "morning 1 night 1" = 1,0,1. Half = 0.5.
- SOS / as needed, STAT, QID and weekly go in frequency, with the counts left at 0 unless a pattern was also said.
- Duration in days: weeks x 7, a month = 30. "To continue", "long term" or "till review" = ongoing, with no days.
- Food: before food / before breakfast = before_food; after food = after_food; empty stomach = empty_stomach; with food or milk = with_food.
- Quantity only when said ("5 ml", "2 puffs", "10 units"). Form only when said or obvious from the list (tab, cap, syrup, inj, ...).
- Leave anything not dictated empty or 0. Do not guess a dose: the app fills the doctor's usual dose itself.

Tests: every investigation ordered ("do CBC", "get x-ray chest", "check HbA1c"), using the list's name when it clearly matches.
Review: "review after / follow up in N days or weeks" = reviewAfterDays.
Changes to the list: "continue same tablets (for N days)" = repeatPrevious "medicines"; "repeat previous prescription" = "all". "Remove / stop / discontinue X", or "... except X", puts X in remove.

Notes: the doctor's notes on the patient's current condition, from what the doctor said only: complaints and how long, examination findings, diagnosis or impression, and advice that is not a medicine or test (fluids, rest, diet). Short clinical lines, one per line, for example:
C/o fever and body pain x 3 days
O/E: throat congested
Impression: viral fever
Advice: plenty of fluids, rest
Never add a diagnosis or advice the doctor did not say, and do not repeat the medicines or tests here. Empty when the dictation has none.`;

/** The clinic's list in a fixed order, so the prompt stays the same between calls and can be cached. */
async function catalogueText(clinicId: string): Promise<string> {
  const [meds, tests] = await Promise.all([
    db.execute<{ name: string; generic: string | null; form: string | null }>(sql`
      select brand_name as name, generic_name as generic, form from drugs
      where clinic_id is null or clinic_id = ${clinicId} order by lower(brand_name) limit 1500`),
    db.execute<{ name: string; full: string | null }>(sql`
      select code as name, full_name as full from lab_tests
      where clinic_id is null or clinic_id = ${clinicId} order by lower(code) limit 500`),
  ]);
  const med = meds.rows.map((r) => `- ${r.name}${r.generic ? ` (${r.generic}${r.form ? `, ${r.form}` : ""})` : r.form ? ` (${r.form})` : ""}`);
  const test = tests.rows.map((r) => `- ${r.name}${r.full ? ` (${r.full})` : ""}`);
  return `The clinic's medicine list:\n${med.join("\n")}\n\nThe clinic's test list:\n${test.join("\n")}`;
}

export async function readWithAI(clinicId: string, text: string): Promise<{ parsed: ParsedPrescription; notes: string } | null> {
  if (!aiEnabled() || !text.trim()) return null;
  try {
    const res = await getClient().beta.messages.parse({
      model: MODEL,
      max_tokens: 8000,
      // If a safety check declines the request, the API retries it on a fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(aiPrescriptionSchema) },
      system: [
        { type: "text", text: INSTRUCTIONS },
        { type: "text", text: await catalogueText(clinicId), cache_control: { type: "ephemeral" } },
      ],
      messages: [{ role: "user", content: `The dictation:\n${text}` }],
    });
    // Every answer is billed, usable or not.
    const u = res.usage;
    await recordUsage(
      clinicId,
      { service: "ai", tokensIn: u.input_tokens, tokensCacheRead: u.cache_read_input_tokens ?? 0, tokensCacheWrite: u.cache_creation_input_tokens ?? 0, tokensOut: u.output_tokens },
      res.model,
    );
    if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens" || !res.parsed_output) {
      console.warn(`AI reader: no usable answer (${res.stop_reason}); using the rule-based parser`);
      return null;
    }
    return toParsed(res.parsed_output);
  } catch (e) {
    const what = e instanceof Anthropic.APIError ? `${e.status ?? ""} ${e.message}` : e instanceof Error ? e.message : String(e);
    console.warn(`AI reader failed; using the rule-based parser: ${what}`);
    return null;
  }
}

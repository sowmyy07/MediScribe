// POST { text, heard? } -> parsed draft. Used when the doctor types or edits the transcript.
// heard: what speech-to-text gave before the doctor's edits, so their word corrections can be learned.
import { after } from "next/server";
import { z } from "zod";
import { apiContext } from "@/lib/current-clinic";
import { buildDraft } from "@/lib/rx/build-draft";
import { learnFromEdit, recordMisses } from "@/lib/stt/learning";
import { usageGate } from "@/lib/billing/usage";

const body = z.object({ text: z.string().max(10000), heard: z.string().max(10000).optional() });

export async function POST(request: Request) {
  const ctx = await apiContext("prescribe");
  if (ctx instanceof Response) return ctx;
  const { clinic } = ctx;
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 400 });
  const { text, heard } = parsed.data;
  // Learn first, so a fix seen for the third time already helps this reading.
  if (heard && heard.trim() !== text.trim()) await learnFromEdit(clinic.id, heard, text);
  // The AI reader is off for the token plan or when the hospital's budget pauses it.
  const { ai } = await usageGate(clinic);
  const draft = await buildDraft(clinic.id, text, undefined, { ai });
  after(() => recordMisses(clinic.id, draft));
  return Response.json({ draft });
}

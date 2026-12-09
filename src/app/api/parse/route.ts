// POST { text, heard? } -> parsed draft. Used when the doctor types or edits the transcript.
// heard: what speech-to-text gave before the doctor's edits, so their word corrections can be learned.
import { after } from "next/server";
import { z } from "zod";
import { getCurrentContext } from "@/lib/current-clinic";
import { buildDraft } from "@/lib/rx/build-draft";
import { learnFromEdit, recordMisses } from "@/lib/stt/learning";

const body = z.object({ text: z.string().max(10000), heard: z.string().max(10000).optional() });

export async function POST(request: Request) {
  const { clinic } = await getCurrentContext();
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 400 });
  const { text, heard } = parsed.data;
  // Learn first, so a fix seen for the third time already helps this reading.
  if (heard && heard.trim() !== text.trim()) await learnFromEdit(clinic.id, heard, text);
  const draft = await buildDraft(clinic.id, text);
  after(() => recordMisses(clinic.id, draft));
  return Response.json({ draft });
}

// POST raw audio (the recording from the mic button) -> transcript + parsed draft, in one round trip.
import { getCurrentContext } from "@/lib/current-clinic";
import { buildDraft } from "@/lib/rx/build-draft";
import { vocabulary } from "@/lib/rx/catalogue";
import { after } from "next/server";
import { DOSE_KEYTERMS, transcribe } from "@/lib/stt/deepgram";
import { applyFixes } from "@/lib/stt/fixes";
import { activeFixes, recordMisses } from "@/lib/stt/learning";

const MAX_BYTES = 10 * 1024 * 1024; // ~10 minutes of compressed speech; far more than one prescription

export async function POST(request: Request) {
  const { clinic } = await getCurrentContext();
  const audio = await request.arrayBuffer();
  if (audio.byteLength === 0) return Response.json({ error: "No audio received" }, { status: 400 });
  if (audio.byteLength > MAX_BYTES) return Response.json({ error: "Recording is too long" }, { status: 413 });

  try {
    const [names, fixes] = await Promise.all([vocabulary(clinic.id, 88), activeFixes(clinic.id)]);
    const heard = await transcribe(audio, request.headers.get("content-type") ?? "audio/webm", [...DOSE_KEYTERMS, ...names]);
    // The doctor sees the text with the learned word fixes already made.
    const transcript = applyFixes(heard, fixes);
    const draft = await buildDraft(clinic.id, transcript, fixes);
    after(() => recordMisses(clinic.id, draft));
    return Response.json({ transcript, draft });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Speech-to-text failed" }, { status: 502 });
  }
}

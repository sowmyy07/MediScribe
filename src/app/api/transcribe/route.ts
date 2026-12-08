// POST raw audio (the recording from the mic button) -> transcript + parsed draft, in one round trip.
import { getCurrentContext } from "@/lib/current-clinic";
import { buildDraft } from "@/lib/rx/build-draft";
import { vocabulary } from "@/lib/rx/catalogue";
import { DOSE_KEYTERMS, transcribe } from "@/lib/stt/deepgram";

const MAX_BYTES = 10 * 1024 * 1024; // ~10 minutes of compressed speech; far more than one prescription

export async function POST(request: Request) {
  const { clinic } = await getCurrentContext();
  const audio = await request.arrayBuffer();
  if (audio.byteLength === 0) return Response.json({ error: "No audio received" }, { status: 400 });
  if (audio.byteLength > MAX_BYTES) return Response.json({ error: "Recording is too long" }, { status: 413 });

  try {
    const keyterms = [...DOSE_KEYTERMS, ...(await vocabulary(clinic.id, 90))];
    const transcript = await transcribe(audio, request.headers.get("content-type") ?? "audio/webm", keyterms);
    const draft = await buildDraft(clinic.id, transcript);
    return Response.json({ transcript, draft });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Speech-to-text failed" }, { status: 502 });
  }
}

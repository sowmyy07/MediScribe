// POST raw audio (the recording from the mic button) -> transcript + parsed draft, in one round trip.
import { apiContext } from "@/lib/current-clinic";
import { buildDraft } from "@/lib/rx/build-draft";
import { vocabulary } from "@/lib/rx/catalogue";
import { after } from "next/server";
import { DOSE_KEYTERMS, transcribe } from "@/lib/stt/deepgram";
import { applyFixes } from "@/lib/stt/fixes";
import { activeFixes, recordMisses } from "@/lib/stt/learning";
import { recordUsage, usageGate } from "@/lib/billing/usage";

const MAX_BYTES = 10 * 1024 * 1024; // ~10 minutes of compressed speech; far more than one prescription

export async function POST(request: Request) {
  const ctx = await apiContext("prescribe");
  if (ctx instanceof Response) return ctx;
  const { clinic } = ctx;
  const audio = await request.arrayBuffer();
  if (audio.byteLength === 0) return Response.json({ error: "No audio received" }, { status: 400 });
  if (audio.byteLength > MAX_BYTES) return Response.json({ error: "Recording is too long" }, { status: 413 });

  // The plan or a used-up budget may pause voice (or only the AI reader).
  const gate = await usageGate(clinic);
  if (!gate.voice) return Response.json({ error: gate.reason }, { status: 402 });

  try {
    const [names, fixes] = await Promise.all([vocabulary(clinic.id, 88), activeFixes(clinic.id)]);
    const heard = await transcribe(audio, request.headers.get("content-type") ?? "audio/webm", [...DOSE_KEYTERMS, ...names]);
    after(() => recordUsage(clinic.id, { service: "voice", seconds: heard.seconds }, "deepgram"));
    // The doctor sees the text with the learned word fixes already made.
    const transcript = applyFixes(heard.text, fixes);
    const draft = await buildDraft(clinic.id, transcript, fixes, { ai: gate.ai });
    after(() => recordMisses(clinic.id, draft));
    return Response.json({ transcript, draft });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Speech-to-text failed" }, { status: 502 });
  }
}

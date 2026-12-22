// Speech-to-text through Deepgram. Server only: the API key never reaches the browser.
// Swap this file to change provider; the rest of the app only calls transcribe().
import "server-only";

const MODEL = "nova-3-medical";
// Deepgram limits keyterm prompting to roughly 500 tokens in total, so keep the list short.
const MAX_KEYTERMS = 100;

// Dose words the doctor says that a general model may mishear.
export const DOSE_KEYTERMS = ["SOS", "BD", "TDS", "OD", "HS", "STAT", "after food", "before food", "empty stomach", "review after", "follow-up after", "five days"];

/** The words heard, and the recording's length in seconds (what Deepgram bills). */
export async function transcribe(audio: ArrayBuffer, mimeType: string, keyterms: string[]): Promise<{ text: string; seconds: number }> {
  const key = process.env.DEEPGRAM_API_KEY;
  if (!key) throw new Error("DEEPGRAM_API_KEY is not set in .env");

  const params = new URLSearchParams({ model: MODEL, language: "en", punctuate: "true" });
  for (const term of [...new Set(keyterms)].slice(0, MAX_KEYTERMS)) params.append("keyterm", term);

  const res = await fetch(`https://api.deepgram.com/v1/listen?${params}`, {
    method: "POST",
    headers: { Authorization: `Token ${key}`, "Content-Type": mimeType || "audio/webm" },
    body: audio,
  });
  if (!res.ok) {
    throw new Error(`Speech-to-text failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  }
  const data = await res.json();
  return { text: data?.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? "", seconds: Number(data?.metadata?.duration) || 0 };
}

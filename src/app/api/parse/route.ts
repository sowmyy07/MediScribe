// POST { text } -> parsed draft. Used when the doctor types or edits the transcript.
import { z } from "zod";
import { getCurrentContext } from "@/lib/current-clinic";
import { buildDraft } from "@/lib/rx/build-draft";

const body = z.object({ text: z.string().max(10000) });

export async function POST(request: Request) {
  const { clinic } = await getCurrentContext();
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 400 });
  return Response.json({ draft: await buildDraft(clinic.id, parsed.data.text) });
}

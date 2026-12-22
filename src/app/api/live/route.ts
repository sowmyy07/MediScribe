// GET: a Server-Sent Events stream of "something changed" signals for the current hospital.
// Screens listen and re-fetch their data, so every open screen updates the moment anything changes.
import { apiContext } from "@/lib/current-clinic";
import { liveBus } from "@/lib/live/bus";

const PING_MS = 25_000; // keeps proxies from closing an idle connection

export async function GET(request: Request) {
  const ctx = await apiContext();
  if (ctx instanceof Response) return ctx;
  const { clinic } = ctx;
  const encoder = new TextEncoder();
  let stop = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (text: string) => {
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          stop();
        }
      };
      send("retry: 3000\n: connected\n\n");
      const unsubscribe = liveBus.subscribe((e) => {
        if (e.clinic === clinic.id) send(`event: change\ndata: ${JSON.stringify({ table: e.table, op: e.op })}\n\n`);
      });
      const ping = setInterval(() => send(": ping\n\n"), PING_MS);
      stop = () => {
        unsubscribe();
        clearInterval(ping);
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };
      request.signal.addEventListener("abort", () => stop());
    },
    cancel() {
      stop();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no", // nginx: do not buffer
    },
  });
}

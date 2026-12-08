// GET: for the host's health check. Answers without touching the database, so a sleeping database
// never makes the app look down.
export function GET() {
  return Response.json({ ok: true });
}

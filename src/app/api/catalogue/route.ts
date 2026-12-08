// GET /api/catalogue?kind=drug|test&q=dol -> options for the search box on the confirm screen.
import { getCurrentContext } from "@/lib/current-clinic";
import { searchDrugs, searchTests } from "@/lib/rx/catalogue";

export async function GET(request: Request) {
  const { clinic } = await getCurrentContext();
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").slice(0, 60);
  const options = url.searchParams.get("kind") === "test" ? await searchTests(clinic.id, q) : await searchDrugs(clinic.id, q);
  return Response.json({ options });
}

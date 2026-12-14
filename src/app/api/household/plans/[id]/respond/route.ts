// /api/household/plans/:id/respond — cada persona acepta (lleva SU porción a su minuta) o rechaza la propuesta.
import { guard, readJson } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { respondHouseholdPlan } from "@/server/household-plans";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { write: true, access: true, consent: true });
  if (g.response) return g.response;
  const [id, body] = [(await params).id, await readJson(request)];
  return handled(() => respondHouseholdPlan(g.user.id, id, body));
}

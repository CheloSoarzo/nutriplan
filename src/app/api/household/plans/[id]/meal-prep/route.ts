// /api/household/plans/:id/meal-prep — meal prep del grupo (vista, sin escribir): tareas consolidadas y reparto.
import { guard, readJson } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { householdMealPrep } from "@/server/household-plans";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { write: true, access: true });
  if (g.response) return g.response;
  const [id, body] = [(await params).id, await readJson(request)];
  return handled(() => householdMealPrep(g.user.id, id, body));
}

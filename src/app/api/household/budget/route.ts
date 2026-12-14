// /api/household/budget — presupuesto del grupo en CLP (semanal o mensual). null lo quita.
import { guard, readJson } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { putHouseholdBudget } from "@/server/household-plans";

export async function PUT(request: Request) {
  const g = await guard(request, { write: true, access: true });
  if (g.response) return g.response;
  const body = await readJson(request);
  return handled(() => putHouseholdBudget(g.user.id, body));
}

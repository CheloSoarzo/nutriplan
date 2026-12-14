// /api/budget — presupuesto alimentario (CLP, diario/semanal/mensual). PUT con versión; amountClp null lo quita.
import { guard, readJson } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { putBudget } from "@/server/real-life";

export async function PUT(request: Request) {
  const g = await guard(request, { write: true, access: true });
  if (g.response) return g.response;
  const body = await readJson(request);
  return handled(async () => ({ budget: await putBudget(g.user.id, body) }));
}

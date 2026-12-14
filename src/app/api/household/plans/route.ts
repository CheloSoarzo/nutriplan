// /api/household/plans — minutas del grupo. GET lista; POST genera (sin IA; solo con perfiles autorizados).
import { guard, readJson } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { generateHouseholdPlan, listHouseholdPlans } from "@/server/household-plans";
import { allowPlanOp } from "@/server/plans";
import { privateJson } from "@/server/session";

export async function GET(request: Request) {
  const g = await guard(request, { access: true });
  if (g.response) return g.response;
  return handled(() => listHouseholdPlans(g.user.id));
}

export async function POST(request: Request) {
  const g = await guard(request, { write: true, access: true, consent: true });
  if (g.response) return g.response;
  if (!allowPlanOp(g.user.id, "generar")) return privateJson({ error: "Demasiadas minutas seguidas. Espera un minuto." }, { status: 429 });
  const body = await readJson(request);
  return handled(() => generateHouseholdPlan(g.user.id, body), 201);
}

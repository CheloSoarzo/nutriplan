// /api/meal-prep — organiza la cocina de la minuta (sin IA). GET: la última guardada. POST: vista previa, o guardar
// con save: true (idempotente con idempotencyKey).
import { guard, readJson } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { lastMealPrep, mealPrep } from "@/server/real-life";

export async function GET(request: Request) {
  const g = await guard(request);
  if (g.response) return g.response;
  return handled(async () => ({ prep: await lastMealPrep(g.user.id) }));
}

export async function POST(request: Request) {
  const g = await guard(request, { write: true, access: true, consent: true });
  if (g.response) return g.response;
  const body = (await readJson(request)) as Record<string, unknown> | undefined;
  return handled(() => mealPrep(g.user.id, body, { save: body?.save === true }));
}

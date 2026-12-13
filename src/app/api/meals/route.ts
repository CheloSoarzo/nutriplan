// /api/meals — diario de comidas de la persona de la sesión (fase B). PostgreSQL con RLS.
// GET ?date=AAAA-MM-DD (o ?from=&to=, hasta 62 días) · POST crea una comida (idempotente con idempotencyKey).
// El teléfono manda solo alimentos y cantidades: los valores nutricionales los calcula el servidor.
import { daysBetween, isIsoDate, localDate } from "@/core/dates";
import { parseMealInput, type MealInput } from "@/core/meal-log";
import { badRequest, guard, readJson } from "@/server/api-guard";
import { createMeal, daySummary, listMeals, mealError } from "@/server/meals";
import { privateJson } from "@/server/session";
import { recordEvent } from "@/server/events";

export async function GET(request: Request) {
  const g = await guard(request, { consent: true });
  if (g.response) return g.response;
  const url = new URL(request.url);
  const date = url.searchParams.get("date");
  const from = url.searchParams.get("from") ?? date ?? localDate();
  const to = url.searchParams.get("to") ?? date ?? from;
  if (!isIsoDate(from) || !isIsoDate(to) || daysBetween(from, to) < 0 || daysBetween(from, to) > 62)
    return badRequest("Rango de fechas no válido.");
  return privateJson({ meals: await listMeals(g.user.id, from, to) });
}

export async function POST(request: Request) {
  const g = await guard(request, { write: true, access: true, consent: true });
  if (g.response) return g.response;
  const today = localDate();
  const parsed = parseMealInput(await readJson(request), { today });
  if ("problem" in parsed) return badRequest(parsed.problem, 422);
  try {
    const { meal, duplicate } = await createMeal(g.user.id, parsed.meal as MealInput, today);
    const day = await daySummary(g.user.id, meal.date, today);
    if (!duplicate) void recordEvent("comida_registrada", g.user.id);
    return privateJson({ meal, duplicate, day }, { status: duplicate ? 200 : 201 });
  } catch (e) {
    return mealError(e);
  }
}

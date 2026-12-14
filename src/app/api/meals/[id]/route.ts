// /api/meals/[id] — ver, editar (con versión) o borrar una comida del diario.
import { localDate } from "@/core/dates";
import { parseMealInput } from "@/core/meal-log";
import { badRequest, guard, readJson } from "@/server/api-guard";
import { daySummary, deleteMeal, getMeal, mealError, updateMeal } from "@/server/meals";
import { privateJson } from "@/server/session";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Ctx) {
  const g = await guard(request, { consent: true });
  if (g.response) return g.response;
  const meal = await getMeal(g.user.id, (await params).id).catch(() => null);
  return meal ? privateJson({ meal }) : privateJson({ error: "La comida ya no existe." }, { status: 404 });
}

export async function PATCH(request: Request, { params }: Ctx) {
  const g = await guard(request, { write: true, access: true, consent: true });
  if (g.response) return g.response;
  const { id } = await params;
  const body = (await readJson(request)) as Record<string, unknown> | undefined;
  if (!body || typeof body.version !== "number") return badRequest("Falta la versión de la comida.");
  const today = localDate();
  const parsed = parseMealInput(body, { partial: true, today });
  if ("problem" in parsed) return badRequest(parsed.problem, 422);
  try {
    const before = await getMeal(g.user.id, id);
    const meal = await updateMeal(g.user.id, id, body.version, parsed.meal);
    // Si cambió de fecha, se devuelven los dos días para que ambas pantallas queden al día.
    const days = [await daySummary(g.user.id, meal.date, today)];
    if (before && before.date !== meal.date) days.push(await daySummary(g.user.id, before.date, today));
    return privateJson({ meal, days });
  } catch (e) {
    return mealError(e);
  }
}

export async function DELETE(request: Request, { params }: Ctx) {
  const g = await guard(request, { write: true, consent: true });
  if (g.response) return g.response;
  const { id } = await params;
  const v = new URL(request.url).searchParams.get("version");
  try {
    const before = await getMeal(g.user.id, id);
    await deleteMeal(g.user.id, id, v === null ? null : Number(v));
    return privateJson({ ok: true, day: before ? await daySummary(g.user.id, before.date, localDate()) : null });
  } catch (e) {
    return mealError(e);
  }
}

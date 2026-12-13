// /api/water — agua del día (GET ?date=), historial (GET ?from=&to=) y nuevo registro (POST, idempotente).
import { daysBetween, isIsoDate, localDate } from "@/core/dates";
import { badRequest, guard, readJson } from "@/server/api-guard";
import { asUser } from "@/server/db";
import { addWater, listWater, parseWater, waterHistory, type WaterInput } from "@/server/water";
import { privateJson } from "@/server/session";

export async function GET(request: Request) {
  const g = await guard(request, { consent: true });
  if (g.response) return g.response;
  const url = new URL(request.url);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  if (from || to) {
    if (!isIsoDate(from) || !isIsoDate(to) || daysBetween(from, to) < 0 || daysBetween(from, to) > 92) return badRequest("Rango no válido.");
    return privateJson({ history: await waterHistory(g.user.id, from, to) });
  }
  const date = url.searchParams.get("date") ?? localDate();
  if (!isIsoDate(date)) return badRequest("Fecha no válida.");
  const entries = await asUser(g.user.id, (c) => listWater(c, date));
  return privateJson({ date, totalMl: entries.reduce((a, e) => a + e.ml, 0), entries });
}

export async function POST(request: Request) {
  const g = await guard(request, { write: true, access: true, consent: true });
  if (g.response) return g.response;
  const parsed = parseWater(await readJson(request), localDate());
  if ("problem" in parsed) return badRequest(parsed.problem, 422);
  const { entry, duplicate } = await addWater(g.user.id, parsed.water as WaterInput);
  return privateJson({ entry, duplicate }, { status: duplicate ? 200 : 201 });
}

// /api/progress?from&to — totales diarios del diario y del agua para el centro de progreso (máximo 400 días).
import { badRequest, guard } from "@/server/api-guard";
import { privateJson } from "@/server/session";
import { daysBetween, isIsoDate } from "@/core/dates";
import { MAX_RANGE_DAYS } from "@/core/progress";
import { progressSeries } from "@/server/progress";

export async function GET(request: Request) {
  const g = await guard(request, { consent: true });
  if (g.response) return g.response;
  const url = new URL(request.url);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  if (!isIsoDate(from) || !isIsoDate(to) || daysBetween(from, to) < 0 || daysBetween(from, to) > MAX_RANGE_DAYS) return badRequest("Rango de fechas no válido.");
  return privateJson(await progressSeries(g.user.id, from, to));
}

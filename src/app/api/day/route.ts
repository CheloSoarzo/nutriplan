// /api/day?date=AAAA-MM-DD — balance del día (objetivo histórico, consumido, restante), comidas y agua.
// Fuente única para Hoy, el diario y el asistente.
import { isIsoDate, localDate } from "@/core/dates";
import { badRequest, guard } from "@/server/api-guard";
import { daySummary, mealError } from "@/server/meals";
import { privateJson } from "@/server/session";

export async function GET(request: Request) {
  const g = await guard(request, { consent: true });
  if (g.response) return g.response;
  const today = localDate();
  const date = new URL(request.url).searchParams.get("date") ?? today;
  if (!isIsoDate(date)) return badRequest("Fecha no válida.");
  try {
    return privateJson({ day: await daySummary(g.user.id, date, today) });
  } catch (e) {
    return mealError(e);
  }
}

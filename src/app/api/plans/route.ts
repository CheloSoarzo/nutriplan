// /api/plans — minutas (fase C2). GET lista las minutas o, con ?desde&hasta, los días vigentes; POST genera una nueva.
// La generación es determinista en el servidor (sin IA) y se guarda con su versión 1.
import { guard, readJson } from "@/server/api-guard";
import { privateJson } from "@/server/session";
import { allowPlanOp, generate, listPlans, planDays, PlanError } from "@/server/plans";
import { isIsoDate, daysBetween } from "@/core/dates";
import { recordEvent } from "@/server/events";

export async function GET(request: Request) {
  const g = await guard(request);
  if (g.response) return g.response;
  const sp = new URL(request.url).searchParams;
  const from = sp.get("desde");
  const to = sp.get("hasta");
  if (from || to) {
    if (!isIsoDate(from) || !isIsoDate(to) || to < from || daysBetween(from, to) > 62) return privateJson({ error: "Rango de fechas no válido." }, { status: 400 });
    return privateJson({ days: await planDays(g.user.id, from, to) });
  }
  return privateJson({ plans: await listPlans(g.user.id) });
}

export async function POST(request: Request) {
  const g = await guard(request, { write: true, access: true, consent: true });
  if (g.response) return g.response;
  if (!allowPlanOp(g.user.id, "generar")) return privateJson({ error: "Demasiadas solicitudes seguidas. Espera un minuto." }, { status: 429 });
  try {
    const t0 = Date.now();
    const r = await generate(g.user.id, await readJson(request));
    if (!r.duplicate) void recordEvent("minuta_generada", g.user.id);
    return privateJson({ plan: r.plan, duplicate: r.duplicate, ms: Date.now() - t0 }, { status: r.duplicate ? 200 : 201 });
  } catch (e) {
    if (e instanceof PlanError) return privateJson({ error: e.message, ...e.extra }, { status: e.status });
    throw e;
  }
}

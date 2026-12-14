// /api/plans/meal?ref=pl-… — una comida de una minuta guardada con sus alternativas (platos e ingredientes) y las
// diferencias nutricionales de cada una. Solo lectura: cambiar algo es un PATCH a /api/plans/:id con confirmación.
import { guard } from "@/server/api-guard";
import { privateJson } from "@/server/session";
import { alternatives, PlanError } from "@/server/plans";

export async function GET(request: Request) {
  const g = await guard(request, { consent: true });
  if (g.response) return g.response;
  const sp = new URL(request.url).searchParams;
  const ref = sp.get("ref") ?? "";
  try {
    return privateJson(await alternatives(g.user.id, ref, {
      quick: sp.get("rapida") === "1",
      maxActive: /^\d{1,3}$/.test(sp.get("activo") ?? "") ? Math.min(240, Number(sp.get("activo"))) : null,
      portable: sp.get("llevar") === "1",
    }));
  } catch (e) {
    if (e instanceof PlanError) return privateJson({ error: e.message, ...e.extra }, { status: e.status });
    throw e;
  }
}

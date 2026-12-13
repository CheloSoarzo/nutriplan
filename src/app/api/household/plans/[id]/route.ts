// /api/household/plans/:id — ver una minuta del grupo (GET ?version=) o proponer un cambio (PATCH, con vista previa,
// versión base e idempotencia). Un cambio nunca se aplica a la minuta personal de nadie sin su aceptación.
import { guard, readJson } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { applyHouseholdOp, getHouseholdPlan } from "@/server/household-plans";
import { allowPlanOp } from "@/server/plans";
import { privateJson } from "@/server/session";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { access: true });
  if (g.response) return g.response;
  const v = Number(new URL(request.url).searchParams.get("version"));
  const id = (await params).id;
  return handled(() => getHouseholdPlan(g.user.id, id, Number.isInteger(v) && v > 0 ? v : undefined));
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { write: true, access: true, consent: true });
  if (g.response) return g.response;
  if (!allowPlanOp(g.user.id, "cambio")) return privateJson({ error: "Demasiados cambios seguidos. Espera un minuto." }, { status: 429 });
  const [id, body] = [(await params).id, await readJson(request)];
  return handled(() => applyHouseholdOp(g.user.id, id, body));
}

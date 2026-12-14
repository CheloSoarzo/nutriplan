// /api/foods/units — peso real de una unidad habitual (p. ej. «mi marraqueta pesa 90 g»). Corrección C1 → C2.
import { guard, readJson } from "@/server/api-guard";
import { privateJson } from "@/server/session";
import { deleteFoodUnit, PlanError, setFoodUnit } from "@/server/plans";

export async function PUT(request: Request) {
  const g = await guard(request, { write: true, access: true, consent: true });
  if (g.response) return g.response;
  try {
    return privateJson({ unit: await setFoodUnit(g.user.id, await readJson(request)) });
  } catch (e) {
    if (e instanceof PlanError) return privateJson({ error: e.message }, { status: e.status });
    throw e;
  }
}

export async function DELETE(request: Request) {
  const g = await guard(request, { write: true });
  if (g.response) return g.response;
  const food = new URL(request.url).searchParams.get("food") ?? "";
  if (!/^[a-z0-9_]{1,64}$/.test(food)) return privateJson({ error: "Solicitud inválida" }, { status: 400 });
  await deleteFoodUnit(g.user.id, food);
  return privateJson({ ok: true });
}

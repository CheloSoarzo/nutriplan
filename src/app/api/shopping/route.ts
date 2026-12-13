// /api/shopping — lista de compras persistente de una minuta (fase C2). GET ?plan=<id> (o la minuta vigente);
// POST agrega un ítem manual. Marcar, editar y quitar: /api/shopping/:id.
import { guard, readJson } from "@/server/api-guard";
import { privateJson } from "@/server/session";
import { addShoppingItem, getShopping, PlanError } from "@/server/plans";

export async function GET(request: Request) {
  const g = await guard(request);
  if (g.response) return g.response;
  const plan = new URL(request.url).searchParams.get("plan");
  return privateJson(await getShopping(g.user.id, plan && /^[0-9a-f-]{36}$/.test(plan) ? plan : null));
}

export async function POST(request: Request) {
  const g = await guard(request, { write: true, access: true });
  if (g.response) return g.response;
  const body = (await readJson(request)) as Record<string, unknown> | undefined;
  try {
    if (!body || typeof body.plan !== "string" || !/^[0-9a-f-]{36}$/.test(body.plan)) throw new PlanError(400, "Falta la minuta.");
    return privateJson({ item: await addShoppingItem(g.user.id, body.plan, body) }, { status: 201 });
  } catch (e) {
    if (e instanceof PlanError) return privateJson({ error: e.message }, { status: e.status });
    throw e;
  }
}

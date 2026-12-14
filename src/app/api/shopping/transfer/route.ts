// /api/shopping/transfer — pasa a la despensa lo marcado como comprado (una sola vez por ítem). No lo da por consumido.
import { guard, readJson } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { PlanError, transferToPantry } from "@/server/plans";

export async function POST(request: Request) {
  const g = await guard(request, { write: true, access: true, consent: true });
  if (g.response) return g.response;
  const body = (await readJson(request)) as Record<string, unknown> | undefined;
  return handled(async () => {
    if (!body || typeof body.plan !== "string" || !/^[0-9a-f-]{36}$/.test(body.plan)) throw new PlanError(400, "Falta la minuta.");
    const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/.test(x)).slice(0, 200) : null;
    return transferToPantry(g.user.id, body.plan, ids);
  });
}

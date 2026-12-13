// /api/household/shopping?plan= — lista consolidada del grupo (GET) y productos agregados a mano (POST).
import { guard, readJson } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { addHouseholdShoppingItem, getHouseholdShopping, isUuid } from "@/server/household-plans";
import { privateJson } from "@/server/session";

export async function GET(request: Request) {
  const g = await guard(request, { access: true });
  if (g.response) return g.response;
  const plan = new URL(request.url).searchParams.get("plan");
  return handled(() => getHouseholdShopping(g.user.id, isUuid(plan) ? plan : null));
}

export async function POST(request: Request) {
  const g = await guard(request, { write: true, access: true, consent: true });
  if (g.response) return g.response;
  const body = (await readJson(request)) as { plan?: unknown } | null;
  if (!isUuid(body?.plan)) return privateJson({ error: "Falta la minuta del grupo." }, { status: 422 });
  return handled(() => addHouseholdShoppingItem(g.user.id, body!.plan as string, body), 201);
}

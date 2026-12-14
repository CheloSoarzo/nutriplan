// /api/household/shopping/transfer — pasar lo comprado a la despensa del grupo (una sola vez).
import { guard, readJson } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { isUuid, transferHouseholdShopping } from "@/server/household-plans";
import { privateJson } from "@/server/session";

export async function POST(request: Request) {
  const g = await guard(request, { write: true, access: true });
  if (g.response) return g.response;
  const body = (await readJson(request)) as { plan?: unknown } | null;
  if (!isUuid(body?.plan)) return privateJson({ error: "Falta la minuta del grupo." }, { status: 422 });
  return handled(() => transferHouseholdShopping(g.user.id, body!.plan as string));
}

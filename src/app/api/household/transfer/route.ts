// /api/household/transfer — entregar la administración a otra persona activa del grupo.
import { guard, readJson } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { transferHousehold } from "@/server/households";

export async function POST(request: Request) {
  const g = await guard(request, { write: true });
  if (g.response) return g.response;
  const body = (await readJson(request)) as { userId?: unknown } | null;
  return handled(() => transferHousehold(g.user.id, body?.userId));
}

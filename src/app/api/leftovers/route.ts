// /api/leftovers — registrar una sobra (fecha de preparación, cantidad y dónde se guardó). Lista: GET /api/pantry.
import { guard, readJson } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { addLeftover } from "@/server/real-life";

export async function POST(request: Request) {
  const g = await guard(request, { write: true, access: true, consent: true });
  if (g.response) return g.response;
  const body = await readJson(request);
  return handled(() => addLeftover(g.user.id, body), 201);
}

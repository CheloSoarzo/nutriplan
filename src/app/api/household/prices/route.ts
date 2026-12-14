// /api/household/prices — precio que ingresa una persona para el grupo (nunca inventado ni obtenido de terceros).
import { guard, readJson } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { addHouseholdPrice } from "@/server/household-plans";

export async function POST(request: Request) {
  const g = await guard(request, { write: true, access: true });
  if (g.response) return g.response;
  const body = await readJson(request);
  return handled(() => addHouseholdPrice(g.user.id, body), 201);
}

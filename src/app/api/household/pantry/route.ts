// /api/household/pantry — despensa del grupo (GET con historial de movimientos) y agregar (POST, idempotente).
import { guard, readJson } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { addHouseholdPantryItem, getHouseholdPantry } from "@/server/household-plans";

export async function GET(request: Request) {
  const g = await guard(request, { access: true });
  if (g.response) return g.response;
  return handled(() => getHouseholdPantry(g.user.id));
}

export async function POST(request: Request) {
  const g = await guard(request, { write: true, access: true, consent: true });
  if (g.response) return g.response;
  const body = await readJson(request);
  return handled(() => addHouseholdPantryItem(g.user.id, body), 201);
}

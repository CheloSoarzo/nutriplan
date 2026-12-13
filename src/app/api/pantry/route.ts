// /api/pantry — despensa persistente (fase C3) y sobras. GET lista; POST agrega (idempotente con idempotencyKey).
import { guard, readJson } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { addPantryItem, getPantry } from "@/server/real-life";

export async function GET(request: Request) {
  const g = await guard(request);
  if (g.response) return g.response;
  return handled(() => getPantry(g.user.id));
}

export async function POST(request: Request) {
  const g = await guard(request, { write: true, access: true, consent: true });
  if (g.response) return g.response;
  const body = await readJson(request);
  return handled(() => addPantryItem(g.user.id, body), 201);
}

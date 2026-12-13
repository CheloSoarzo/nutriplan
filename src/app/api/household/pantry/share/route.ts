// /api/household/pantry/share — pasar un alimento de la despensa personal a la del grupo, o devolverlo.
import { guard, readJson } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { shareHouseholdPantry } from "@/server/household-plans";

export async function POST(request: Request) {
  const g = await guard(request, { write: true, access: true });
  if (g.response) return g.response;
  const body = await readJson(request);
  return handled(() => shareHouseholdPantry(g.user.id, body));
}

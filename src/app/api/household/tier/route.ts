import { guard, readJson } from "@/server/api-guard";
import { localDate } from "@/core/dates";
import { setHouseholdTier } from "@/server/households";
import { handled } from "@/server/route-util";

// /api/household/tier — quien administra elige la modalidad del grupo (Dúo o Familia). Preliminar: sin cobros.
export async function POST(request: Request) {
  const g = await guard(request, { write: true, access: true });
  if (g.response) return g.response;
  const body = await readJson(request);
  return handled(() => setHouseholdTier(g.user.id, body, localDate()));
}

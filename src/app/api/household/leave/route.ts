// /api/household/leave — salir del grupo. La cuenta, el diario, los objetivos y las preferencias propias siguen intactos.
import { guard } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { leaveHousehold } from "@/server/households";

export async function POST(request: Request) {
  const g = await guard(request, { write: true });
  if (g.response) return g.response;
  return handled(() => leaveHousehold(g.user.id));
}

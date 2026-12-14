// /api/household/me — privacidad y consentimiento propios en el grupo (los decide solo la persona). Revocar el
// consentimiento borra al instante su perfil compartido e invalida las propuestas pendientes que lo usaban.
import { guard, readJson } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { updateMyMembership } from "@/server/households";
import { invalidateProposalsFor } from "@/server/household-plans";
import { localDate } from "@/core/dates";

export async function PATCH(request: Request) {
  const g = await guard(request, { write: true });
  if (g.response) return g.response;
  const body = await readJson(request);
  return handled(() => updateMyMembership(g.user.id, body, localDate(), (c, hid) => invalidateProposalsFor(c, hid, g.user.id)));
}

// /api/household/invites/:id — revocar una invitación sin usar.
import { guard } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { revokeInvite } from "@/server/households";
import { isUuid } from "@/server/household-plans";
import { privateJson } from "@/server/session";

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { write: true });
  if (g.response) return g.response;
  const id = (await params).id;
  if (!isUuid(id)) return privateJson({ error: "Esa invitación no existe." }, { status: 404 });
  return handled(() => revokeInvite(g.user.id, id));
}

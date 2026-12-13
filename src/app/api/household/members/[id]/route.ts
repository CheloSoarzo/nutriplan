// /api/household/members/:id — quien administra cambia permisos sobre lo compartido (PATCH) o quita a alguien (DELETE).
// Nunca da acceso a datos privados de esa persona.
import { guard, readJson } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { removeMember, setMemberPermissions } from "@/server/households";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { write: true, access: true });
  if (g.response) return g.response;
  const [id, body] = [(await params).id, await readJson(request)];
  return handled(() => setMemberPermissions(g.user.id, id, body));
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { write: true });
  if (g.response) return g.response;
  const id = (await params).id;
  return handled(() => removeMember(g.user.id, id));
}

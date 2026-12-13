// /api/household/invites — crear una invitación (correo, enlace o código). El enlace y el código se muestran una sola
// vez; en la base solo queda su hash. Nunca se escriben en logs.
import { guard, readJson } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { createInvite } from "@/server/households";

export async function POST(request: Request) {
  const g = await guard(request, { write: true, access: true, consent: true });
  if (g.response) return g.response;
  const body = await readJson(request);
  const origin = process.env.BETTER_AUTH_URL?.replace(/\/$/, "") || new URL(request.url).origin;
  return handled(() => createInvite(g.user.id, body, origin), 201);
}

// /api/household/join — revisar (preview: true) o aceptar una invitación. Requiere sesión: el invitado entra o crea
// su cuenta primero. Intentos limitados por persona (protección contra fuerza bruta de códigos).
import { guard, readJson } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { acceptInvite, previewInvite } from "@/server/households";
import { localDate } from "@/core/dates";

export async function POST(request: Request) {
  const g = await guard(request, { write: true });
  if (g.response) return g.response;
  const body = (await readJson(request)) as { preview?: unknown } | null;
  if (body?.preview === true) return handled(() => previewInvite(g.user.id, body));
  const g2 = await guard(request, { write: true, access: true, consent: true });
  if (g2.response) return g2.response;
  return handled(() => acceptInvite(g.user.id, body, localDate()));
}

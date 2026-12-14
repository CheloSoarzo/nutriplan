// /api/household — grupo «Comamos juntos» de la persona (fase C4). GET lo muestra; POST lo crea; DELETE lo elimina
// (solo quien administra, escribiendo el nombre exacto). Nada de esto muestra datos privados de otros integrantes.
import { guard, readJson } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { createHousehold, deleteHousehold, getHousehold } from "@/server/households";
import { localDate } from "@/core/dates";

export async function GET(request: Request) {
  const g = await guard(request, { access: true });
  if (g.response) return g.response;
  return handled(() => getHousehold(g.user.id, localDate()));
}

export async function POST(request: Request) {
  const g = await guard(request, { write: true, access: true, consent: true });
  if (g.response) return g.response;
  const body = await readJson(request);
  return handled(() => createHousehold(g.user.id, body, localDate()), 201);
}

export async function DELETE(request: Request) {
  const g = await guard(request, { write: true });
  if (g.response) return g.response;
  const body = (await readJson(request)) as { confirmName?: unknown } | null;
  return handled(() => deleteHousehold(g.user.id, body?.confirmName));
}

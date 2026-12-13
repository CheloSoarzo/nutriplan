// /api/leftovers/:id — marcar usada o descartada, excluirla del generador, registrar que se descongeló, o quitarla.
import { guard, readJson } from "@/server/api-guard";
import { privateJson } from "@/server/session";
import { handled } from "@/server/route-util";
import { deleteLeftover, updateLeftover } from "@/server/real-life";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { write: true, access: true, consent: true });
  if (g.response) return g.response;
  const [id, body] = [(await params).id, await readJson(request)];
  return handled(async () => ({ leftover: await updateLeftover(g.user.id, id, body) }));
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { write: true });
  if (g.response) return g.response;
  return (await deleteLeftover(g.user.id, (await params).id)) ? privateJson({ ok: true }) : privateJson({ error: "No encontramos esa sobra." }, { status: 404 });
}

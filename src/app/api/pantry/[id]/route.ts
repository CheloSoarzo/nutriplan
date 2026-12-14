// /api/pantry/:id — editar (con versión) o quitar un alimento de la despensa. Nunca descuenta solo.
import { guard, readJson } from "@/server/api-guard";
import { privateJson } from "@/server/session";
import { handled } from "@/server/route-util";
import { deletePantryItem, updatePantryItem } from "@/server/real-life";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { write: true, access: true, consent: true });
  if (g.response) return g.response;
  const [id, body] = [(await params).id, await readJson(request)];
  return handled(async () => ({ item: await updatePantryItem(g.user.id, id, body) }));
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { write: true });
  if (g.response) return g.response;
  return (await deletePantryItem(g.user.id, (await params).id)) ? privateJson({ ok: true }) : privateJson({ error: "No encontramos ese alimento." }, { status: 404 });
}

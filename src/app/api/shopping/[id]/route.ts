// /api/shopping/:id — marcar comprado, «ya lo tengo», cambiar la cantidad (con versión) o quitar un ítem manual.
import { guard, readJson } from "@/server/api-guard";
import { privateJson } from "@/server/session";
import { deleteShoppingItem, PlanError, updateShoppingItem } from "@/server/plans";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { write: true, access: true });
  if (g.response) return g.response;
  try {
    return privateJson({ item: await updateShoppingItem(g.user.id, (await params).id, await readJson(request)) });
  } catch (e) {
    if (e instanceof PlanError) return privateJson({ error: e.message, ...e.extra }, { status: e.status });
    throw e;
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { write: true });
  if (g.response) return g.response;
  return (await deleteShoppingItem(g.user.id, (await params).id))
    ? privateJson({ ok: true })
    : privateJson({ error: "Solo se pueden quitar ítems agregados a mano o que ya no están en la minuta." }, { status: 404 });
}

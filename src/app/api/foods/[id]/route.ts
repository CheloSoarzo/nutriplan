// /api/foods/[id] — borrar un alimento propio. Las comidas ya registradas no cambian (guardan su propia copia).
import { guard } from "@/server/api-guard";
import { deleteCustomFood } from "@/server/foods";
import { privateJson } from "@/server/session";

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { write: true });
  if (g.response) return g.response;
  const ok = await deleteCustomFood(g.user.id, (await params).id);
  return ok ? privateJson({ ok }) : privateJson({ error: "No encontrado" }, { status: 404 });
}

// /api/prices/:id — quitar un precio.
import { guard } from "@/server/api-guard";
import { privateJson } from "@/server/session";
import { deletePrice } from "@/server/real-life";

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { write: true });
  if (g.response) return g.response;
  return (await deletePrice(g.user.id, (await params).id)) ? privateJson({ ok: true }) : privateJson({ error: "No encontramos ese precio." }, { status: 404 });
}

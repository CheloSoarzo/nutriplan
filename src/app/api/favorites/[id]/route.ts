// /api/favorites/:id — ver, cambiar (con versión) o quitar una comida habitual o un alimento favorito.
import { guard, readJson } from "@/server/api-guard";
import { privateJson } from "@/server/session";
import { FavoriteError, getFavorite, parseFavorite, removeFavorite, updateFavorite } from "@/server/favorites";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request);
  if (g.response) return g.response;
  const f = await getFavorite(g.user.id, (await params).id);
  return f ? privateJson({ favorite: f }) : privateJson({ error: "No encontramos ese favorito." }, { status: 404 });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { write: true, access: true, consent: true });
  if (g.response) return g.response;
  const body = (await readJson(request)) as Record<string, unknown> | undefined;
  if (!body || typeof body.version !== "number") return privateJson({ error: "Solicitud inválida" }, { status: 400 });
  const parsed = parseFavorite(body, true);
  if ("problem" in parsed) return privateJson({ error: parsed.problem }, { status: 422 });
  try {
    return privateJson({ favorite: await updateFavorite(g.user.id, (await params).id, body.version, parsed.fav as never) });
  } catch (e) {
    if (e instanceof FavoriteError) return privateJson({ error: e.message, current: e.current ?? null }, { status: e.status });
    throw e;
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { write: true, consent: true });
  if (g.response) return g.response;
  const ok = await removeFavorite(g.user.id, { id: (await params).id });
  return ok ? privateJson({ ok: true }) : privateJson({ error: "No encontramos ese favorito." }, { status: 404 });
}

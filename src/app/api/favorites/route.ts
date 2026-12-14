// /api/favorites — alimentos favoritos y comidas habituales (fase C1).
// GET: solo sesión. POST/DELETE: cuenta habilitada y consentimiento (se derivan del diario de comidas).
// POST es idempotente: repetir el mismo favorito devuelve el existente (duplicate: true).
import { guard, readJson } from "@/server/api-guard";
import { privateJson } from "@/server/session";
import { addFavorite, FavoriteError, listFavorites, parseFavorite, removeFavorite, type FavoriteInput } from "@/server/favorites";

export async function GET(request: Request) {
  const g = await guard(request);
  if (g.response) return g.response;
  return privateJson({ favorites: await listFavorites(g.user.id) });
}

export async function POST(request: Request) {
  const g = await guard(request, { write: true, access: true, consent: true });
  if (g.response) return g.response;
  const parsed = parseFavorite(await readJson(request));
  if ("problem" in parsed) return privateJson({ error: parsed.problem }, { status: 422 });
  try {
    const r = await addFavorite(g.user.id, parsed.fav as FavoriteInput);
    return privateJson(r, { status: r.duplicate ? 200 : 201 });
  } catch (e) {
    if (e instanceof FavoriteError) return privateJson({ error: e.message, current: e.current ?? null }, { status: e.status });
    throw e;
  }
}

/** Quitar un alimento favorito por referencia: DELETE /api/favorites?ref=catalog:palta */
export async function DELETE(request: Request) {
  const g = await guard(request, { write: true, consent: true });
  if (g.response) return g.response;
  const ref = new URL(request.url).searchParams.get("ref");
  if (!ref) return privateJson({ error: "Solicitud inválida" }, { status: 400 });
  const ok = await removeFavorite(g.user.id, { ref });
  return ok ? privateJson({ ok: true }) : privateJson({ error: "No estaba en tus favoritos." }, { status: 404 });
}

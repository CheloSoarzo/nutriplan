// /api/foods — buscar alimentos (catálogo en PostgreSQL + propios), ver fichas por referencia y crear alimentos
// propios (desde la etiqueta o valores propios). Búsqueda determinista, sin IA. Nunca se inventan valores.
import { guard, readJson } from "@/server/api-guard";
import { clearSearches, createCustomFood, foodCards, rememberSearch, searchFoods } from "@/server/foods";
import { privateJson } from "@/server/session";

const CATEGORIES = new Set(["carnes", "pescados_mariscos", "huevos", "lacteos", "verduras", "frutas", "legumbres", "cereales", "panes", "frutos_secos", "semillas", "condimentos", "bebidas", "preparaciones", "otros", "propios"]);

export async function GET(request: Request) {
  const g = await guard(request, { consent: true });
  if (g.response) return g.response;
  const sp = new URL(request.url).searchParams;
  const ids = sp.get("refs");
  if (ids) return privateJson({ foods: await foodCards(g.user.id, ids.split(",").filter(Boolean)) });
  const category = sp.get("categoria");
  const cat = category && CATEGORIES.has(category) ? category : null;
  // Explorar una categoría sin texto muestra más alimentos (hasta 60).
  const r = await searchFoods(g.user.id, sp.get("q") ?? "", { category: cat, limit: cat && !(sp.get("q") ?? "").trim() ? 60 : 30 });
  return privateJson({ foods: r.results, favorites: r.favorites, frequent: r.frequent, recent: r.recent });
}

export async function POST(request: Request) {
  const g = await guard(request, { write: true, access: true, consent: true });
  if (g.response) return g.response;
  const body = (await readJson(request)) as Record<string, unknown> | undefined;
  // Elegir un resultado guarda la búsqueda en el historial de la persona (no es un alimento nuevo).
  if (body && typeof body.busqueda === "string") {
    await rememberSearch(g.user.id, body.busqueda, typeof body.ref === "string" ? body.ref : null);
    return privateJson({ ok: true });
  }
  const r = await createCustomFood(g.user.id, body);
  return "problem" in r ? privateJson({ error: r.problem }, { status: r.status }) : privateJson({ food: r.food }, { status: 201 });
}

export async function DELETE(request: Request) {
  const g = await guard(request, { write: true, consent: true });
  if (g.response) return g.response;
  if (new URL(request.url).searchParams.get("historial") !== "1") return privateJson({ error: "Solicitud inválida" }, { status: 400 });
  await clearSearches(g.user.id);
  return privateJson({ ok: true });
}

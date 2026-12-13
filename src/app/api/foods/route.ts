// /api/foods — buscar alimentos (catálogo + propios) y crear alimentos propios (desde la etiqueta o valores
// propios). Nunca se inventan valores: si faltan, se piden.
import { guard, readJson } from "@/server/api-guard";
import { createCustomFood, searchFoods } from "@/server/foods";
import { privateJson } from "@/server/session";

export async function GET(request: Request) {
  const g = await guard(request, { consent: true });
  if (g.response) return g.response;
  const q = new URL(request.url).searchParams.get("q") ?? "";
  return privateJson({ foods: await searchFoods(g.user.id, q) });
}

export async function POST(request: Request) {
  const g = await guard(request, { write: true, access: true, consent: true });
  if (g.response) return g.response;
  const r = await createCustomFood(g.user.id, await readJson(request));
  return "problem" in r ? privateJson({ error: r.problem }, { status: r.status }) : privateJson({ food: r.food }, { status: 201 });
}

// /api/household/plans/:id/options?comida=AAAA-MM-DD|momento&fun=1&activo=10 — platos compatibles con todas las
// personas de esa comida (sin decir quién tiene qué restricción).
import { guard } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { householdOptions } from "@/server/household-plans";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { access: true });
  if (g.response) return g.response;
  const sp = new URL(request.url).searchParams;
  const max = sp.has("activo") ? Number(sp.get("activo")) : null;
  const id = (await params).id;
  return handled(() => householdOptions(g.user.id, id, sp.get("comida") ?? "", { fun: sp.get("fun") === "1", maxActive: Number.isFinite(max) ? max : null }));
}

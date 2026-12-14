// /api/kitchen — «Cocina con lo que tienes». Solo lectura: propone recetas según la despensa; cambiar la minuta es
// un PATCH a /api/plans/:id con confirmación; lo que falta se agrega a compras con POST /api/shopping.
import { guard, readJson } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { kitchenOptions } from "@/server/real-life";

export async function POST(request: Request) {
  const g = await guard(request, { write: true, consent: true });
  if (g.response) return g.response;
  const body = await readJson(request);
  return handled(() => kitchenOptions(g.user.id, body));
}

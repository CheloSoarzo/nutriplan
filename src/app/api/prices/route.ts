// /api/prices — precios que informa la persona (nunca inventados ni extraídos de sitios). GET incluye el presupuesto.
import { guard, readJson } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { addPrice, getPrices } from "@/server/real-life";

export async function GET(request: Request) {
  const g = await guard(request);
  if (g.response) return g.response;
  return handled(() => getPrices(g.user.id));
}

export async function POST(request: Request) {
  const g = await guard(request, { write: true, access: true });
  if (g.response) return g.response;
  const body = await readJson(request);
  return handled(async () => ({ price: await addPrice(g.user.id, body) }), 201);
}

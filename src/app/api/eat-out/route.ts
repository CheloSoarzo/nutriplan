// /api/eat-out — «Voy a comer afuera». Solo lectura: estima opciones con platos tipo del catálogo (no del local).
import { guard, readJson } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { eatOut } from "@/server/real-life";

export async function POST(request: Request) {
  const g = await guard(request, { write: true, consent: true });
  if (g.response) return g.response;
  const body = await readJson(request);
  return handled(() => eatOut(g.user.id, body));
}

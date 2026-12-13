// /api/household/pantry/:id/move — movimiento confirmado (consumo, preparación, ajuste, descarte). Idempotente; nunca
// deja cantidades negativas. No hay descuentos automáticos por generar minutas.
import { guard, readJson } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { moveHouseholdPantry } from "@/server/household-plans";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { write: true, access: true });
  if (g.response) return g.response;
  const [id, body] = [(await params).id, await readJson(request)];
  return handled(() => moveHouseholdPantry(g.user.id, id, body));
}

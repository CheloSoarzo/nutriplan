// /api/household/shopping/:id — marcar, cantidad, precio (PATCH con versión) o quitar un producto manual (DELETE).
import { guard, readJson } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { deleteHouseholdShoppingItem, updateHouseholdShoppingItem } from "@/server/household-plans";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { write: true, access: true });
  if (g.response) return g.response;
  const [id, body] = [(await params).id, await readJson(request)];
  return handled(() => updateHouseholdShoppingItem(g.user.id, id, body));
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { write: true });
  if (g.response) return g.response;
  const id = (await params).id;
  return handled(() => deleteHouseholdShoppingItem(g.user.id, id));
}

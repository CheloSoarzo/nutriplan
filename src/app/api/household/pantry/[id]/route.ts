// /api/household/pantry/:id — quitar un alimento de la despensa del grupo.
import { guard } from "@/server/api-guard";
import { handled } from "@/server/route-util";
import { deleteHouseholdPantryItem } from "@/server/household-plans";

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { write: true });
  if (g.response) return g.response;
  const id = (await params).id;
  return handled(() => deleteHouseholdPantryItem(g.user.id, id));
}

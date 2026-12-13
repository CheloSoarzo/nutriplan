// DELETE /api/account — elimina la cuenta de la sesión y todos sus datos. Pide escribir ELIMINAR para confirmar.
// No exige cuenta habilitada: eliminar los propios datos es un derecho aunque la cuenta esté pausada.
import { currentUser } from "@/server/auth";
import { deleteAccount } from "@/server/account";
import { foreignOrigin, privateJson, unauthorized } from "@/server/session";

export async function DELETE(request: Request) {
  const bad = foreignOrigin(request);
  if (bad) return bad;
  const user = await currentUser(request.headers);
  if (!user) return unauthorized();
  const body = (await request.json().catch(() => null)) as { confirm?: unknown } | null;
  if (body?.confirm !== "ELIMINAR") return privateJson({ error: "Escribe ELIMINAR para confirmar." }, { status: 400 });
  const ok = await deleteAccount(user.id);
  return privateJson({ ok }, { status: ok ? 200 : 404 });
}

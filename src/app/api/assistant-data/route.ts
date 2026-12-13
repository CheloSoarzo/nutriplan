// DELETE /api/assistant-data — borra la memoria y la conversación del asistente de la persona de la sesión.
// Cerrar sesión no borra nada en el servidor: eso lo hace Better Auth (/api/auth/sign-out) y el teléfono
// limpia su almacenamiento y cachés (src/lib/clear-user-data.ts).
import { currentUser } from "@/server/auth";
import { foreignOrigin, privateJson, unauthorized } from "@/server/session";
import { userStore } from "@/server/store";

export async function DELETE(request: Request) {
  const bad = foreignOrigin(request);
  if (bad) return bad;
  const user = await currentUser(request.headers);
  if (!user) return unauthorized();
  await (await userStore()).clearUser(user.id);
  return privateJson({ ok: true });
}

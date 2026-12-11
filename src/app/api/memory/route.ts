// /api/memory — lo que el asistente recuerda de esta persona. Solo la persona de la sesión puede verlo o borrarlo
// (sesión de Better Auth en el servidor + RLS en la base de datos).
import { removeMemory } from "@/ai/memory";
import { currentUser } from "@/server/auth";
import { accessDenied } from "@/server/access";
import { privateJson, unauthorized } from "@/server/session";
import { userStore } from "@/server/store";

export async function GET(request: Request) {
  const user = await currentUser(request.headers);
  if (!user) return unauthorized();
  const denied = await accessDenied(user);
  if (denied) return denied;
  return privateJson({ items: await (await userStore()).getMemory(user.id) });
}

/** DELETE /api/memory?id=x borra una nota; sin id, borra toda la memoria. */
export async function DELETE(request: Request) {
  const user = await currentUser(request.headers);
  if (!user) return unauthorized();
  const denied = await accessDenied(user);
  if (denied) return denied;
  const store = await userStore();
  const id = new URL(request.url).searchParams.get("id");
  const items = id ? removeMemory(await store.getMemory(user.id), id) : [];
  await store.setMemory(user.id, items);
  return privateJson({ items });
}

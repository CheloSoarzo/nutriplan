// /api/memory — lo que el asistente recuerda de esta persona. Solo la persona de la sesión puede verlo o borrarlo.
import { removeMemory } from "@/ai/memory";
import { privateJson, session } from "@/server/session";
import { fileStore } from "@/server/store";

export async function GET(request: Request) {
  const { userId, setCookie } = session(request);
  return privateJson(
    { items: setCookie ? [] : await fileStore.getMemory(userId) },
    { setCookie },
  );
}

/** DELETE /api/memory?id=x borra una nota; sin id, borra toda la memoria. */
export async function DELETE(request: Request) {
  const { userId, setCookie } = session(request);
  const id = new URL(request.url).searchParams.get("id");
  const items = id ? removeMemory(await fileStore.getMemory(userId), id) : [];
  await fileStore.setMemory(userId, items);
  return privateJson({ items }, { setCookie });
}

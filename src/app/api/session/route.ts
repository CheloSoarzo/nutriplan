// DELETE /api/session — "cerrar sesión" del prototipo: borra todo lo de esta persona en el servidor y entrega
// una sesión nueva. El teléfono, además, limpia su almacenamiento y cachés (src/lib/clear-user-data.ts).
import { randomBytes } from "node:crypto";
import { cookieFor, isHttps, privateJson, session } from "@/server/session";
import { fileStore } from "@/server/store";

export async function DELETE(request: Request) {
  const { userId, setCookie } = session(request);
  if (!setCookie) await fileStore.clearUser(userId);
  return privateJson(
    { ok: true },
    { setCookie: cookieFor(randomBytes(16).toString("hex"), isHttps(request)) },
  );
}

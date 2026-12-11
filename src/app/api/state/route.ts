// /api/state — datos de la app de la persona de la sesión (perfil, entrenamientos, medidas, evaluaciones…).
// Se guardan en PostgreSQL con RLS; el teléfono solo guarda una copia de trabajo.
import { currentUser } from "@/server/auth";
import { privateJson, unauthorized } from "@/server/session";
import { cleanState, getState, patchState } from "@/server/user-state";

export async function GET(request: Request) {
  const user = await currentUser(request.headers);
  if (!user) return unauthorized();
  return privateJson({ state: await getState(user.id) });
}

export async function PATCH(request: Request) {
  const user = await currentUser(request.headers);
  if (!user) return unauthorized();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return privateJson({ error: "Solicitud inválida" }, { status: 400 });
  }
  const patch = cleanState(body);
  if (!patch) return privateJson({ error: "Datos no válidos o demasiado grandes" }, { status: 413 });
  await patchState(user.id, patch);
  return privateJson({ ok: true });
}

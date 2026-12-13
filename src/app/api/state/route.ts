// /api/state — datos de la app de la persona de la sesión (perfil, entrenamientos, medidas, evaluaciones…).
// Se guardan en PostgreSQL con RLS; el teléfono solo guarda una copia de trabajo.
import { currentUser } from "@/server/auth";
import { foreignOrigin, privateJson, unauthorized } from "@/server/session";
import { cleanState, getState, patchState } from "@/server/user-state";
import { sanitizeBody } from "@/core/targets";
import { todayIso } from "@/mocks/plan";

export async function GET(request: Request) {
  const user = await currentUser(request.headers);
  if (!user) return unauthorized();
  return privateJson({ state: await getState(user.id) });
}

export async function PATCH(request: Request) {
  const bad = foreignOrigin(request);
  if (bad) return bad;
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
  // El perfil se valida en el servidor (edad mínima, rangos, objetivo): el teléfono no es la única protección.
  if (patch.body !== undefined) {
    const checked = sanitizeBody(patch.body, todayIso());
    if ("problem" in checked) return privateJson({ error: checked.problem }, { status: 422 });
    patch.body = checked.body;
  }
  await patchState(user.id, patch);
  return privateJson({ ok: true });
}

// /api/state — datos de la app de la persona de la sesión (perfil, entrenamientos, medidas, evaluaciones…).
// Se guardan en PostgreSQL con RLS; el teléfono solo guarda una copia de trabajo.
// - GET: solo sesión (ver lo propio es un derecho aunque la cuenta esté pausada o sin consentimiento).
// - PATCH: cuenta habilitada; las claves con datos de salud exigen el consentimiento vigente.
//   Control de concurrencia: `{ patch, base }` con la versión de cada clave; si otro dispositivo guardó antes → 409.
import { consentDenied, guard, readJson } from "@/server/api-guard";
import { privateJson } from "@/server/session";
import { cleanBase, cleanState, getStateWithVersions, patchState, type StateKey } from "@/server/user-state";
import { sanitizeBody } from "@/core/targets";
import { localDate } from "@/core/dates";
import { sanitizeLifestyle } from "@/core/lifestyle";
import { recordEvent } from "@/server/events";

/** Claves que no son datos de salud: el trato del asistente y el estilo de vida (horarios, cocina, presupuesto). */
const NON_HEALTH: StateKey[] = ["profile", "lifestyle"];

export async function GET(request: Request) {
  const g = await guard(request);
  if (g.response) return g.response;
  const { state, versions } = await getStateWithVersions(g.user.id);
  return privateJson({ state, versions });
}

/** Hidratación: solo las unidades habituales de la persona (nombre y ml). */
function cleanHydration(v: unknown) {
  const units = Array.isArray((v as { units?: unknown })?.units) ? (v as { units: unknown[] }).units : [];
  return {
    units: units
      .filter((u): u is { name: string; ml: number } => !!u && typeof (u as { name?: unknown }).name === "string" && Number.isInteger((u as { ml?: unknown }).ml))
      .filter((u) => u.ml >= 10 && u.ml <= 3000)
      .slice(0, 6)
      .map((u) => ({ name: u.name.trim().slice(0, 20) || "Vaso", ml: u.ml })),
  };
}

export async function PATCH(request: Request) {
  const g = await guard(request, { write: true, access: true });
  if (g.response) return g.response;
  const raw = (await readJson(request)) as Record<string, unknown> | undefined;
  if (raw === undefined) return privateJson({ error: "Solicitud inválida" }, { status: 400 });
  // Formato nuevo { patch, base } o el antiguo (el objeto es el parche).
  const wrapped = !!raw && typeof raw === "object" && "patch" in raw;
  const patch = cleanState(wrapped ? raw.patch : raw);
  if (!patch) return privateJson({ error: "Datos no válidos o demasiado grandes" }, { status: 413 });
  const base = wrapped ? cleanBase(raw.base) : null;
  if ((Object.keys(patch) as StateKey[]).some((k) => !NON_HEALTH.includes(k))) {
    const denied = await consentDenied(g.user.id);
    if (denied) return denied;
  }
  // El perfil se valida en el servidor (edad mínima, rangos, objetivo): el teléfono no es la única protección.
  if (patch.body !== undefined) {
    const checked = sanitizeBody(patch.body, localDate());
    if ("problem" in checked) return privateJson({ error: checked.problem }, { status: 422 });
    patch.body = checked.body;
  }
  if (patch.hydration !== undefined) patch.hydration = cleanHydration(patch.hydration);
  if (patch.lifestyle !== undefined) patch.lifestyle = sanitizeLifestyle(patch.lifestyle);
  const r = await patchState(g.user.id, patch, base);
  if (!r.ok)
    return privateJson(
      {
        error: "Otro dispositivo guardó cambios antes. Revisa la versión guardada.",
        conflicts: r.conflicts,
        state: Object.fromEntries(r.conflicts.map((k) => [k, r.state[k] ?? null])),
        versions: r.versions,
      },
      { status: 409 },
    );
  // Métrica sin datos de salud: la primera vez que se guarda el trato del asistente termina el onboarding.
  if (patch.profile !== undefined && (r.versions as Record<string, number> | undefined)?.profile === 1) void recordEvent("onboarding_completo", g.user.id);
  return privateJson({ ok: true, versions: r.versions });
}

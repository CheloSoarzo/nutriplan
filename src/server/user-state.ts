// Estado de la app por persona en PostgreSQL (RLS). Solo claves conocidas y con tamaño acotado.
import { asUser } from "./db";

export const STATE_KEYS = ["body", "trainings", "bodyEvals", "measurements", "overrides", "profile", "hydration", "lifestyle"] as const;
export type StateKey = (typeof STATE_KEYS)[number];
export type UserState = Partial<Record<StateKey, unknown>>;
export const MAX_STATE_BYTES = 256_000;

/** Deja solo las claves conocidas con el tipo esperado; null si no es válido. */
export function cleanState(input: unknown): UserState | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const src = input as Record<string, unknown>;
  const out: UserState = {};
  for (const k of STATE_KEYS) {
    if (!(k in src)) continue;
    const v = src[k];
    const isList = k === "trainings" || k === "bodyEvals" || k === "measurements";
    if (isList ? !Array.isArray(v) : v !== null && (typeof v !== "object" || Array.isArray(v))) return null;
    out[k] = v;
  }
  return JSON.stringify(out).length <= MAX_STATE_BYTES ? out : null;
}

export type StateVersions = Partial<Record<StateKey, number>>;

export async function getState(userId: string): Promise<UserState> {
  return (await getStateWithVersions(userId)).state;
}

export async function getStateWithVersions(userId: string): Promise<{ state: UserState; versions: StateVersions }> {
  return asUser(userId, async (c) => {
    const r = await c.query<{ data: UserState; versions: StateVersions }>("select data, versions from app.user_state");
    return { state: r.rows[0]?.data ?? {}, versions: r.rows[0]?.versions ?? {} };
  });
}

/** Versiones base que manda el teléfono: solo claves conocidas y enteros. */
export function cleanBase(input: unknown): StateVersions | null {
  if (input === undefined || input === null) return null;
  if (typeof input !== "object" || Array.isArray(input)) return null;
  const out: StateVersions = {};
  for (const k of STATE_KEYS) {
    const v = (input as Record<string, unknown>)[k];
    if (typeof v === "number" && Number.isInteger(v) && v >= 0) out[k] = v;
  }
  return out;
}

export type PatchResult =
  | { ok: true; versions: StateVersions }
  | { ok: false; conflicts: StateKey[]; state: UserState; versions: StateVersions };

/**
 * Mezcla las claves recibidas con lo guardado (las demás se conservan). Control de concurrencia por clave:
 * si el teléfono dice desde qué versión cambió (`base`) y otro dispositivo guardó después, no se pisa: se
 * devuelve el conflicto con lo guardado. Sin `base` (clientes antiguos) se acepta como antes.
 */
export async function patchState(userId: string, patch: UserState, base: StateVersions | null = null): Promise<PatchResult> {
  return asUser(userId, async (c) => {
    await c.query(
      "insert into app.user_state (user_id, data, updated_at) values ($1, '{}'::jsonb, now()) on conflict (user_id) do nothing",
      [userId],
    );
    const r = await c.query<{ data: UserState; versions: StateVersions }>("select data, versions from app.user_state for update");
    const cur = r.rows[0] ?? { data: {}, versions: {} };
    const versions: StateVersions = { ...(cur.versions ?? {}) };
    const keys = Object.keys(patch) as StateKey[];
    if (base) {
      const conflicts = keys.filter((k) => k in base && (versions[k] ?? 0) !== base[k]);
      if (conflicts.length) return { ok: false, conflicts, state: cur.data, versions };
    }
    for (const k of keys) versions[k] = (versions[k] ?? 0) + 1;
    await c.query(
      "update app.user_state set data = data || $1::jsonb, versions = $2::jsonb, updated_at = now()",
      [JSON.stringify(patch), JSON.stringify(versions)],
    );
    return { ok: true, versions };
  });
}

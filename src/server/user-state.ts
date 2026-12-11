// Estado de la app por persona en PostgreSQL (RLS). Solo claves conocidas y con tamaño acotado.
import { asUser } from "./db";

export const STATE_KEYS = ["body", "trainings", "bodyEvals", "measurements", "overrides", "profile"] as const;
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

export async function getState(userId: string): Promise<UserState> {
  return asUser(userId, async (c) => {
    const r = await c.query<{ data: UserState }>("select data from app.user_state");
    return r.rows[0]?.data ?? {};
  });
}

/** Mezcla las claves recibidas con lo guardado (las demás se conservan). */
export async function patchState(userId: string, patch: UserState): Promise<void> {
  await asUser(userId, (c) =>
    c.query(
      `insert into app.user_state (user_id, data, updated_at) values ($1, $2, now())
       on conflict (user_id) do update set data = app.user_state.data || excluded.data, updated_at = now()`,
      [userId, JSON.stringify(patch)],
    ),
  );
}

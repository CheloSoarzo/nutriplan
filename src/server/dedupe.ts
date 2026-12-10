// Evita solicitudes duplicadas (doble toque, reintento del navegador, red lenta): si llega la misma solicitud
// de la misma persona mientras la primera está en curso o pocos segundos después, se devuelve la misma
// respuesta sin llamar de nuevo al modelo ni cobrar otra vez.
import { createHash } from "node:crypto";

type Entry<T> = { at: number; value?: T; pending?: Promise<T> };
const entries = new Map<string, Entry<unknown>>();

export const dedupeWindowMs = (
  env: Record<string, string | undefined> = process.env,
) => (Number(env.AI_DEDUPE_SECONDS) || 20) * 1000;

export function requestKey(userId: string, parts: unknown[]): string {
  const h = createHash("sha256").update(userId);
  for (const p of parts)
    h.update("\u0000").update(
      typeof p === "string" ? p : JSON.stringify(p ?? null),
    );
  return h.digest("hex");
}

/** Ejecuta `fn` una sola vez por clave dentro de la ventana. `duplicate` indica si se reutilizó. */
export async function once<T>(
  key: string,
  fn: () => Promise<T>,
  now = Date.now(),
  windowMs = dedupeWindowMs(),
): Promise<{ value: T; duplicate: boolean }> {
  for (const [k, e] of entries)
    if (!e.pending && now - e.at > windowMs) entries.delete(k);
  const hit = entries.get(key) as Entry<T> | undefined;
  if (hit?.pending) return { value: await hit.pending, duplicate: true };
  if (hit && "value" in hit && now - hit.at <= windowMs)
    return { value: hit.value as T, duplicate: true };
  const pending = fn();
  entries.set(key, { at: now, pending });
  try {
    const value = await pending;
    entries.set(key, { at: Date.now(), value });
    return { value, duplicate: false };
  } catch (e) {
    entries.delete(key);
    throw e;
  }
}

export function resetDedupe() {
  entries.clear();
}

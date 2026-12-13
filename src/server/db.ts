// Conexión a PostgreSQL (Etapa B). Los datos de cada persona se leen y escriben con `asUser`, que cambia al
// rol eat4fun_app y fija app.user_id: las políticas RLS impiden ver o tocar filas de otra persona aunque el
// código tuviera un error (D4, ADR-013).
import { AsyncLocalStorage } from "node:async_hooks";
import { Pool, type PoolClient } from "pg";

const g = globalThis as unknown as { __e4fPool?: Pool; __e4fShared?: Pool };
/** Marca que el código corre dentro de una transacción de asUser (retiene una conexión del pool principal). */
const inTx = new AsyncLocalStorage<true>();
// Si una conexión no se libera, mejor un error a los 10 s que la app colgada para siempre (fase E3).
const CONNECT_TIMEOUT_MS = Number(process.env.DATABASE_CONNECT_TIMEOUT_MS) || 10_000;

export const hasDatabase = () => !!process.env.DATABASE_URL;

export function db(): Pool {
  if (!process.env.DATABASE_URL)
    throw new Error("Falta DATABASE_URL en .env.local");
  // Diagnóstico (E4F_POOL_CHECK=1): pedir otra conexión del pool principal dentro de asUser puede agotar el pool
  // con carga (fase E3). Lo compartido debe usar sharedDb().
  if (process.env.E4F_POOL_CHECK && inTx.getStore()) console.warn("[db] db() dentro de asUser:", new Error().stack?.split("\n")[2]?.trim());
  g.__e4fPool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: Number(process.env.DATABASE_POOL_MAX) || 10,
    connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
  });
  return g.__e4fPool;
}

/**
 * Pool aparte y pequeño para datos compartidos que no son de una persona (catálogo, configuración comercial). Se
 * puede usar dentro de una transacción de asUser sin competir por sus conexiones: antes, con tantas personas a la
 * vez como conexiones, el catálogo esperaba una conexión que nunca se liberaba y la app quedaba colgada (fase E3).
 */
export function sharedDb(): Pool {
  if (!process.env.DATABASE_URL)
    throw new Error("Falta DATABASE_URL en .env.local");
  g.__e4fShared ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: Number(process.env.DATABASE_SHARED_POOL_MAX) || 2,
    connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
  });
  return g.__e4fShared;
}

/** Ejecuta `fn` en una transacción como la persona `userId`, con RLS activo. */
export async function asUser<T>(
  userId: string,
  fn: (c: PoolClient) => Promise<T>,
): Promise<T> {
  if (!userId) throw new Error("asUser sin usuario");
  const c = await db().connect();
  try {
    await c.query("begin");
    await c.query("set local role eat4fun_app");
    await c.query("select set_config('app.user_id', $1, true)", [userId]);
    const out = await inTx.run(true, () => fn(c));
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

export async function closeDb() {
  await g.__e4fPool?.end();
  await g.__e4fShared?.end();
  g.__e4fPool = undefined;
  g.__e4fShared = undefined;
}

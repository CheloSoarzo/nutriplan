// Conexión a PostgreSQL (Etapa B). Los datos de cada persona se leen y escriben con `asUser`, que cambia al
// rol eat4fun_app y fija app.user_id: las políticas RLS impiden ver o tocar filas de otra persona aunque el
// código tuviera un error (D4, ADR-013).
import { Pool, type PoolClient } from "pg";

const g = globalThis as unknown as { __e4fPool?: Pool };

export const hasDatabase = () => !!process.env.DATABASE_URL;

export function db(): Pool {
  if (!process.env.DATABASE_URL)
    throw new Error("Falta DATABASE_URL en .env.local");
  g.__e4fPool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: Number(process.env.DATABASE_POOL_MAX) || 10,
  });
  return g.__e4fPool;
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
    const out = await fn(c);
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
  g.__e4fPool = undefined;
}

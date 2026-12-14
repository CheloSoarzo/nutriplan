// Fase E3 (prueba de carga): con 50 personas a la vez el servidor quedó colgado. Causa: dentro de una transacción de
// asUser (que retiene una conexión del pool) se cargaba el catálogo con OTRA conexión del mismo pool; con tantas
// transacciones abiertas como conexiones, nadie podía avanzar (todas «idle in transaction»). Esta prueba lo reproduce
// con un pool de 2 conexiones y el catálogo frío: debe terminar, no colgarse.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { localDate } from "@/core/dates";

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
const N = 6;
const ids = Array.from({ length: N }, (_, i) => `pool_${Date.now()}_${i}`);

suite("pool de conexiones bajo concurrencia (fase E3)", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.DATABASE_POOL_MAX = "2";
    const { db, closeDb } = await import("./db");
    await closeDb();
    for (const id of ids) await db().query(`insert into "user" (id, name, email, "emailVerified") values ($1, $1, $1 || '@ejemplo.cl', true)`, [id]);
  });
  afterAll(async () => {
    const { db, closeDb } = await import("./db");
    await db().query(`delete from "user" where id = any($1)`, [ids]);
    await closeDb();
    delete process.env.DATABASE_POOL_MAX;
  });

  it("varias comidas a la vez con el catálogo frío y 2 conexiones: todas se guardan", async () => {
    const { resetCatalogCache } = await import("./catalog");
    const { createMeal } = await import("./meals");
    resetCatalogCache();
    const today = localDate();
    const run = Promise.all(
      ids.map((id) => createMeal(id, { date: today, time: null, slot: "almuerzo", origin: "manual", plannedMealId: null, title: null, idempotencyKey: null, items: [{ ref: "catalog:arroz", quantity: 150, unit: "g" }] } as never, today)),
    );
    const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error("colgado: el pool se agotó")), 15_000));
    const out = (await Promise.race([run, timeout])) as { meal: { totals: { kcal: number } } }[];
    expect(out).toHaveLength(N);
    for (const r of out) expect(r.meal.totals.kcal).toBeGreaterThan(0);
  }, 30_000);
});

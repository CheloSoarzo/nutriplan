// Registro de bajas (fase E, migración 025): restaurar un respaldo anterior no reactiva cuentas eliminadas.
import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite("registro de bajas", () => {
  const A = `baja_a_${Date.now()}`;
  const B = `baja_b_${Date.now()}`;
  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    const { db } = await import("./db");
    for (const id of [A, B])
      await db().query(`insert into "user" (id, name, email, "emailVerified") values ($1, $1, $1 || '@ejemplo.cl', true)`, [id]);
  });
  afterAll(async () => {
    const { db, closeDb } = await import("./db");
    await db().query(`delete from "user" where id = any($1)`, [[A, B]]);
    await closeDb();
    delete process.env.DATABASE_URL;
  });

  it("eliminar deja solo la huella del id; restaurar y reaplicar vuelve a eliminar la cuenta", async () => {
    const { deleteAccount } = await import("./account");
    const { db } = await import("./db");
    expect(await deleteAccount(A)).toBe(true);
    const led = await db().query("select id_hash from app.deletion_ledger where id_hash = app.account_id_hash($1)", [A]);
    expect(led.rows).toHaveLength(1);
    expect(led.rows[0].id_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(led.rows[0].id_hash).not.toContain(A);

    // Simula restaurar un respaldo anterior a la baja: la cuenta vuelve y el registro restaurado no la tiene.
    await db().query(`insert into "user" (id, name, email, "emailVerified") values ($1, $1, $1 || '@ejemplo.cl', true)`, [A]);
    const csv = led.rows.map((r) => `${r.id_hash},2026-12-13T00:00:00Z`).join("\n") + "\n";
    const out = execFileSync("psql", [url!, "-X", "-At", "-v", "ON_ERROR_STOP=1", "-f", "db/ops/reaplicar-bajas.sql"], { input: csv }).toString();
    expect(out).toMatch(/^1$/m);
    expect((await db().query('select 1 from "user" where id = $1', [A])).rowCount).toBe(0);
    expect((await db().query('select 1 from "user" where id = $1', [B])).rowCount).toBe(1);
  });

  it("el rol personal no ve el registro de bajas", async () => {
    const { asUser } = await import("./db");
    await expect(asUser(B, (c) => c.query("select * from app.deletion_ledger"))).rejects.toThrow(/permission denied/);
  });
});

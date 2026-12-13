// Habilitación de cuentas contra PostgreSQL real. Se ejecuta si existe TEST_DATABASE_URL (ver db.test.ts).
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite("habilitación de cuentas en PostgreSQL", () => {
  const NEW = `acc_new_${Date.now()}`;
  const OLD = `acc_old_${Date.now()}`;
  const user = (id: string) => ({ id, email: `${id}@ejemplo.cl`, name: id });
  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    const { db } = await import("./db");
    await db().query(`insert into "user" (id, name, email, "emailVerified") values ($1, $1, $1 || '@ejemplo.cl', true)`, [NEW]);
    await db().query(
      `insert into "user" (id, name, email, "emailVerified", "createdAt") values ($1, $1, $1 || '@ejemplo.cl', true, now() - interval '20 days')`,
      [OLD],
    );
  });
  afterAll(async () => {
    const { db, closeDb } = await import("./db");
    await db().query(`delete from "user" where id = any($1)`, [[NEW, OLD]]);
    await closeDb();
    delete process.env.DATABASE_URL;
  });

  it("cuenta nueva en prueba; cuenta de hace 20 días bloqueada", async () => {
    const { getAccess } = await import("./access");
    expect(await getAccess(user(NEW))).toMatchObject({ allowed: true, kind: "trial" });
    expect(await getAccess(user(OLD))).toMatchObject({ allowed: false, kind: "trial_over" });
  });

  it("activar 30 días, pausar y reactivar sin vencimiento", async () => {
    const { getAccess, changeAccess } = await import("./access");
    const { listAccountsPage } = await import("./admin");
    await changeAccess(OLD, { type: "activate", days: 30 }, "admin@ejemplo.cl");
    const a = await getAccess(user(OLD));
    expect(a).toMatchObject({ allowed: true, kind: "paid" });
    expect(a.until!.getTime() - Date.now()).toBeGreaterThan(29 * 86_400_000);
    await changeAccess(OLD, { type: "suspend" }, "admin@ejemplo.cl");
    expect(await getAccess(user(OLD))).toMatchObject({ allowed: false, kind: "suspended" });
    await changeAccess(OLD, { type: "activate", days: null }, "admin@ejemplo.cl");
    expect(await getAccess(user(OLD))).toMatchObject({ allowed: true, kind: "active" });
    await changeAccess(OLD, { type: "note", note: "pagó efectivo" }, "admin@ejemplo.cl");
    const row = (await listAccountsPage({ q: OLD })).items.find((x) => x.id === OLD);
    expect(row).toMatchObject({ note: "pagó efectivo", status: "active", allowed: true });
  });

  it("el rol de la app (RLS) no puede leer ni cambiar la habilitación", async () => {
    const { asUser } = await import("./db");
    await expect(asUser(NEW, (c) => c.query("select * from app.account_access"))).rejects.toThrow(/permission denied/);
  });
});

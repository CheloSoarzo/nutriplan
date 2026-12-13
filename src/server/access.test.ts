// Habilitación de cuentas contra PostgreSQL real. Se ejecuta si existe TEST_DATABASE_URL (ver db.test.ts).
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite("habilitación de cuentas en PostgreSQL", () => {
  const NEW = `acc_new_${Date.now()}`;
  const OLD = `acc_old_${Date.now()}`;
  const user = (id: string) => ({ id, email: `${id}@ejemplo.cl`, name: id });
  const ADMIN = { id: `adm_${Date.now()}`, label: "admin:admin@ejemplo.cl" };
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
    await changeAccess(OLD, { type: "activate", days: 30 }, ADMIN);
    const a = await getAccess(user(OLD));
    expect(a).toMatchObject({ allowed: true, kind: "paid" });
    expect(a.until!.getTime() - Date.now()).toBeGreaterThan(29 * 86_400_000);
    await changeAccess(OLD, { type: "suspend" }, ADMIN);
    expect(await getAccess(user(OLD))).toMatchObject({ allowed: false, kind: "suspended" });
    await changeAccess(OLD, { type: "activate", days: null }, ADMIN);
    expect(await getAccess(user(OLD))).toMatchObject({ allowed: true, kind: "active" });
    await changeAccess(OLD, { type: "note", note: "pagó efectivo" }, ADMIN);
    const row = (await listAccountsPage({ q: OLD })).items.find((x) => x.id === OLD);
    expect(row).toMatchObject({ note: "pagó efectivo", status: "active", allowed: true });

    // Registro de auditoría (fase E): una fila por acción, en orden, sin la nota libre.
    const { db } = await import("./db");
    const log = await db().query(
      "select actor_id, actor, action, result, detail from app.admin_audit where target_user_id = $1 order by id",
      [OLD],
    );
    expect(log.rows.map((r) => [r.action, r.result])).toEqual([
      ["habilitar_dias", "ok"],
      ["pausar", "ok"],
      ["habilitar_sin_vencimiento", "ok"],
      ["editar_nota", "ok"],
    ]);
    expect(log.rows[0]).toMatchObject({ actor_id: ADMIN.id, actor: ADMIN.label, detail: { estado_antes: "trial", estado_despues: "active", dias: 30 } });
    expect(log.rows[1].detail).toMatchObject({ estado_antes: "active", estado_despues: "suspended" });
    expect(JSON.stringify(log.rows)).not.toContain("efectivo");
    expect(log.rows[3].detail).toMatchObject({ nota_cambiada: true });
  });

  it("el registro de auditoría no se puede editar, borrar ni vaciar", async () => {
    const { db } = await import("./db");
    await expect(db().query("update app.admin_audit set result = 'ok' where target_user_id = $1", [OLD])).rejects.toThrow(/solo admite agregar/);
    await expect(db().query("delete from app.admin_audit where target_user_id = $1", [OLD])).rejects.toThrow(/solo admite agregar/);
    await expect(db().query("truncate app.admin_audit")).rejects.toThrow(/no se puede vaciar|permission denied/);
    await expect(
      db().query("insert into app.admin_audit (actor, action, result) values ('cualquiera', 'pausar', 'ok')"),
    ).rejects.toThrow(/check constraint/);
  });

  it("un cambio sobre una cuenta inexistente queda registrado como error", async () => {
    const { changeAccess } = await import("./access");
    const ghost = `no_existe_${Date.now()}`;
    await expect(changeAccess(ghost, { type: "suspend" }, ADMIN)).rejects.toThrow();
    const { db } = await import("./db");
    const r = await db().query("select action, result from app.admin_audit where target_user_id = $1", [ghost]);
    expect(r.rows).toEqual([{ action: "pausar", result: "error" }]);
  });

  it("el rol de la app (RLS) no puede leer ni cambiar la habilitación", async () => {
    const { asUser } = await import("./db");
    await expect(asUser(NEW, (c) => c.query("select * from app.account_access"))).rejects.toThrow(/permission denied/);
    await expect(asUser(NEW, (c) => c.query("select * from app.admin_audit"))).rejects.toThrow(/permission denied/);
  });
});

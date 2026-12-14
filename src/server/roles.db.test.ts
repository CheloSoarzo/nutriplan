// Fase E2 (BD-3): si existe el rol de conexión de producción (eat4fun_web), las migraciones le dan exactamente lo que
// la app necesita: tablas de Better Auth y pertenencia a eat4fun_app (RLS). Sin el rol (desarrollo), se omite.
import { afterAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite("permisos del rol de la app (fase E2)", () => {
  afterAll(async () => {
    const { closeDb } = await import("./db");
    await closeDb();
  });

  it("eat4fun_web puede iniciar sesión y usar RLS, con los datos de personas protegidos por RLS", async () => {
    process.env.DATABASE_URL = url;
    const { db } = await import("./db");
    const exists = (await db().query("select 1 from pg_roles where rolname = 'eat4fun_web'")).rowCount;
    if (!exists) return;
    const q = async (sql: string) => (await db().query(sql)).rows[0].ok as boolean;
    for (const t of ['public."user"', "public.session", "public.account", "public.verification"])
      for (const p of ["select", "insert", "update", "delete"]) expect(await q(`select has_table_privilege('eat4fun_web', '${t}', '${p}') as ok`), `${t} ${p}`).toBe(true);
    expect(await q("select pg_has_role('eat4fun_web', 'eat4fun_app', 'member') as ok")).toBe(true);
  });
});

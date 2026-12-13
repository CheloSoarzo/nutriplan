// Consentimientos y eliminación de cuenta contra PostgreSQL real (se ejecuta con TEST_DATABASE_URL).
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite("consentimientos y eliminación de cuenta (PostgreSQL)", () => {
  const A = `priv_a_${Date.now()}`;
  const B = `priv_b_${Date.now()}`;
  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    const { db } = await import("./db");
    for (const id of [A, B])
      await db().query(`insert into "user" (id, name, email, "emailVerified") values ($1, $1, $1 || '@ejemplo.cl', true)`, [id]);
  });
  afterAll(async () => {
    const { db, closeDb } = await import("./db");
    await db().query(`delete from "user" where id = any($1)`, [[A, B]]);
    await db().query(`delete from app.payment where external_reference like 'test_priv_%'`);
    await closeDb();
    delete process.env.DATABASE_URL;
  });

  it("el consentimiento queda con versión y fecha, y cada persona ve solo el suyo", async () => {
    const { setConsent, getConsents } = await import("./consent");
    await setConsent(A, "ia_nube", true);
    expect((await getConsents(A)).ia_nube.granted).toBe(true);
    expect((await getConsents(B)).ia_nube.granted).toBe(false);
    await setConsent(A, "ia_nube", false);
    const after = await getConsents(A);
    expect(after.ia_nube.granted).toBe(false);
    expect(after.ia_nube.version).toBeTruthy();
    const { asUser } = await import("./db");
    // El historial no se reescribe: la persona no puede borrar ni editar filas.
    await expect(asUser(A, (c) => c.query("delete from app.consent"))).rejects.toThrow(/permission denied/);
    await expect(asUser(B, (c) => c.query("insert into app.consent (user_id, kind, version, granted) values ($1, 'ia_nube', 'x', true)", [A]))).rejects.toThrow(
      /row-level security/,
    );
  });

  it("exportar trae lo de la persona y eliminar borra todo salvo el pago, que queda anónimo", async () => {
    const { db } = await import("./db");
    const { patchState } = await import("./user-state");
    const { exportAccount, deleteAccount } = await import("./account");
    await patchState(B, { trainings: [] });
    const { setConsent } = await import("./consent");
    await setConsent(B, "datos_salud", true);
    await db().query("insert into app.payment (user_id, external_reference, amount_clp, days, status) values ($1, $2, 5000, 30, 'paid')", [
      B,
      `test_priv_${Date.now()}`,
    ]);
    const data = await exportAccount(B);
    expect(data.cuenta?.id).toBe(B);
    expect(data.consentimientos).toHaveLength(1);
    expect(data.pagos).toHaveLength(1);
    expect(JSON.stringify(data)).not.toContain(A);
    expect(await deleteAccount(B)).toBe(true);
    const left = await db().query(
      `select (select count(*) from "user" where id = $1)::int as u,
              (select count(*) from app.payment where user_id = $1)::int as p,
              (select count(*) from app.payment where external_reference like 'test_priv_%' and user_id is null)::int as anon`,
      [B],
    );
    expect(left.rows[0]).toEqual({ u: 0, p: 0, anon: 1 });
    // A no se ve afectada.
    expect((await exportAccount(A)).cuenta?.id).toBe(A);
  });
});

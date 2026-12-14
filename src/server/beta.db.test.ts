// Beta privada (A6, migración 026) contra PostgreSQL real: invitación obligatoria, cupo con concurrencia,
// activación, extensión manual de la prueba, comentarios y panel sin datos de salud.
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
const T = Date.now();
const mail = (n: string) => `beta_${n}_${T}@ejemplo.cl`;
const actor = { id: null, label: "admin:jefa@eat4fun.cl" };

suite("beta privada", () => {
  const U = `beta_u_${T}`;
  beforeAll(async () => {
    process.env.DATABASE_URL = url;
  });
  afterAll(async () => {
    const { db, closeDb } = await import("./db");
    await db().query("delete from app.beta_invite where email like $1", [`beta_%_${T}@ejemplo.cl`]);
    await db().query(`delete from "user" where id = $1`, [U]);
    await closeDb();
    delete process.env.DATABASE_URL;
  });

  it("sin ACCESS_INVITE_ONLY todo sigue igual; con él solo invitados o administración crean cuenta", async () => {
    const { invitedOrAdmin, mayRequestLink, inviteBeta } = await import("./beta");
    expect(await invitedOrAdmin(mail("x"), {})).toBe(true);
    const env = { ACCESS_INVITE_ONLY: "1", ADMIN_EMAILS: "jefa@eat4fun.cl", ACCESS_BETA_MAX: "500" };
    expect(await invitedOrAdmin(mail("x"), env)).toBe(false);
    expect(await mayRequestLink(mail("x"), env)).toBe(false);
    expect(await invitedOrAdmin("jefa@eat4fun.cl", env)).toBe(true);
    expect(await inviteBeta(` ${mail("a").toUpperCase()} `, actor, env)).toEqual({ ok: true });
    expect(await invitedOrAdmin(mail("a"), env)).toBe(true);
    expect(await inviteBeta(mail("a"), actor, env)).toEqual({ ok: false, reason: "ya_invitado" });
    expect(await inviteBeta("no-es-correo", actor, env)).toEqual({ ok: false, reason: "correo_invalido" });
  });

  it("el cupo se respeta aunque se invite en paralelo", async () => {
    const { inviteBeta } = await import("./beta");
    const { db } = await import("./db");
    const vigentes = Number((await db().query("select count(*) as n from app.beta_invite where revoked_at is null")).rows[0].n);
    const env = { ACCESS_INVITE_ONLY: "1", ACCESS_BETA_MAX: String(vigentes + 3) };
    const r = await Promise.all(Array.from({ length: 8 }, (_, i) => inviteBeta(mail(`c${i}`), actor, env)));
    expect(r.filter((x) => x.ok)).toHaveLength(3);
    expect(r.filter((x) => !x.ok && x.reason === "cupo_completo")).toHaveLength(5);
    const audit = await db().query("select detail from app.admin_audit where action = 'invitar_beta' order by id desc limit 8");
    // El registro de auditoría nunca guarda el correo invitado.
    expect(JSON.stringify(audit.rows)).not.toContain("@ejemplo.cl");
  });

  it("al crear la cuenta se activa la invitación; quien tiene cuenta entra aunque se retire la invitación", async () => {
    const { activateInvite, revokeInvite, invitedOrAdmin, mayRequestLink, inviteBeta } = await import("./beta");
    const { db } = await import("./db");
    const env = { ACCESS_INVITE_ONLY: "1", ACCESS_BETA_MAX: "500" };
    await inviteBeta(mail("u"), actor, env);
    await db().query(`insert into "user" (id, name, email, "emailVerified") values ($1, 'Beta U', $2, true)`, [U, mail("u")]);
    await activateInvite(U, mail("u"));
    const row = (await db().query("select user_id, activated_at from app.beta_invite where email = $1", [mail("u")])).rows[0];
    expect(row.user_id).toBe(U);
    expect(row.activated_at).toBeTruthy();
    expect(await revokeInvite(mail("u"), actor)).toBe(true);
    expect(await invitedOrAdmin(mail("u"), env)).toBe(false);
    expect(await mayRequestLink(mail("u"), env)).toBe(true);
  });

  it("extender la prueba suma días desde hoy si ya terminó y queda auditado", async () => {
    const { changeAccess, getAccess } = await import("./access");
    const { db } = await import("./db");
    await getAccess({ id: U, email: mail("u"), name: "Beta U" } as never);
    await db().query("update app.account_access set status = 'trial', trial_ends_at = now() - interval '2 days' where user_id = $1", [U]);
    expect((await getAccess({ id: U, email: mail("u"), name: "Beta U" } as never)).kind).toBe("trial_over");
    await changeAccess(U, { type: "extend_trial", days: 3 }, actor);
    const a = await getAccess({ id: U, email: mail("u"), name: "Beta U" } as never);
    expect(a.kind).toBe("trial");
    const left = (new Date(a.until!).getTime() - Date.now()) / 86_400_000;
    expect(left).toBeGreaterThan(2.9);
    expect(left).toBeLessThan(3.1);
    const audit = await db().query("select result, detail from app.admin_audit where action = 'extender_prueba' and target_user_id = $1", [U]);
    expect(audit.rows[0].result).toBe("ok");
    expect(audit.rows[0].detail.dias).toBe(3);
  });

  it("comentarios y panel: cuenta, nota y texto; sin datos de perfil ni salud", async () => {
    const { recordFeedback, betaOverview, recentFeedback, hasEvaluation } = await import("./beta");
    expect(await recordFeedback(U, { kind: "evaluacion", rating: 9 })).toBe(false);
    expect(await recordFeedback(U, { kind: "error", body: "   " })).toBe(false);
    expect(await hasEvaluation(U)).toBe(false);
    expect(await recordFeedback(U, { kind: "evaluacion", rating: 4, body: "Lo mejor: la minuta" })).toBe(true);
    expect(await recordFeedback(U, { kind: "error", body: "El PDF no abre" })).toBe(true);
    expect(await hasEvaluation(U)).toBe(true);
    const { summary, participants } = await betaOverview({ ACCESS_BETA_MAX: "20" });
    const p = participants.find((x) => x.userId === U)!;
    expect(p.feedback).toBe(2);
    expect(p.revoked).toBe(true);
    expect(summary.errors).toBeGreaterThanOrEqual(1);
    expect(Object.keys(p).sort()).toEqual(
      ["activatedAt", "activeDays7", "aiCalls", "aiUsd", "email", "feedback", "invitedAt", "lastSeen", "name", "revoked", "status", "trialEndsAt", "userId"].sort(),
    );
    const fb = await recentFeedback(10);
    expect(fb.some((f) => f.body === "El PDF no abre" && f.name === "Beta U")).toBe(true);
  });

  it("el día activo se registra una sola vez por día", async () => {
    const { recordActiveDay } = await import("./events");
    const { userHash } = await import("./metrics");
    const { db } = await import("./db");
    await recordActiveDay(U);
    await recordActiveDay(U);
    const n = await db().query("select count(*) as n from app.product_event where kind = 'dia_activo' and user_hash = $1", [userHash(U)]);
    expect(Number(n.rows[0].n)).toBe(1);
  });

  it("eliminar la cuenta borra su invitación y sus comentarios", async () => {
    const { deleteAccount } = await import("./account");
    const { db } = await import("./db");
    expect(await deleteAccount(U)).toBe(true);
    expect((await db().query("select 1 from app.beta_invite where user_id = $1", [U])).rowCount).toBe(0);
    expect((await db().query("select 1 from app.beta_feedback where user_id = $1", [U])).rowCount).toBe(0);
  });
});

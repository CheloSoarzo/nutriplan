// Apertura pública (migración 027): una prueba por persona y límites antiabuso, contra PostgreSQL real.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { canonicalEmail, isDisposable, signupLimits } from "./signup-guard";

describe("correo canónico y desechables", () => {
  it("Gmail sin puntos ni etiqueta; otros dominios solo sin etiqueta", () => {
    expect(canonicalEmail(" Ana.Perez+prueba@GoogleMail.com ")).toBe("anaperez@gmail.com");
    expect(canonicalEmail("ana.perez@gmail.com")).toBe("anaperez@gmail.com");
    expect(canonicalEmail("ana.perez+x@empresa.cl")).toBe("ana.perez@empresa.cl");
  });
  it("bloquea dominios desechables y subdominios, y acepta la lista extra", () => {
    expect(isDisposable("x@mailinator.com", {})).toBe(true);
    expect(isDisposable("x@eu.mailinator.com", {})).toBe(true);
    expect(isDisposable("x@gmail.com", {})).toBe(false);
    expect(isDisposable("x@raro.cl", { DISPOSABLE_EMAIL_DOMAINS: "raro.cl" })).toBe(true);
  });
  it("límites por defecto y configurables", () => {
    expect(signupLimits({})).toEqual({ accountsPerIpDay: 3, accountsPerDay: 100, linksPerIpHour: 10, linksPerEmailHour: 5 });
    expect(signupLimits({ SIGNUP_MAX_PER_DAY: "20" }).accountsPerDay).toBe(20);
  });
});

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
const T = Date.now();

suite("registro público contra la base", () => {
  const ids: string[] = [];
  const hdr = (ip: string) => new Headers({ "cf-connecting-ip": ip });
  beforeAll(() => {
    process.env.DATABASE_URL = url;
  });
  afterAll(async () => {
    const { db, closeDb } = await import("./db");
    await db().query(`delete from "user" where id = any($1)`, [ids]);
    await closeDb();
    delete process.env.DATABASE_URL;
  });

  it("límite de enlaces por IP y por correo, con registro de intentos sin IP ni correo en claro", async () => {
    const { checkLinkRequest } = await import("./signup-guard");
    const { db } = await import("./db");
    const env = { SIGNUP_LINKS_PER_IP_HOUR: "3", SIGNUP_LINKS_PER_EMAIL_HOUR: "2" };
    const ip = `10.9.${T % 200}.1`;
    expect((await checkLinkRequest(`l1_${T}@ejemplo.cl`, hdr(ip), env)).ok).toBe(true);
    expect((await checkLinkRequest(`l1_${T}@ejemplo.cl`, hdr(ip), env)).ok).toBe(true);
    expect(await checkLinkRequest(`l1_${T}@ejemplo.cl`, hdr(`10.8.${T % 200}.2`), env)).toEqual({ ok: false, reason: "limite_correo" });
    expect((await checkLinkRequest(`l2_${T}@ejemplo.cl`, hdr(ip), env)).ok).toBe(true);
    expect(await checkLinkRequest(`l3_${T}@ejemplo.cl`, hdr(ip), env)).toEqual({ ok: false, reason: "limite_ip" });
    expect(await checkLinkRequest("x@yopmail.com", hdr(`10.4.${T % 200}.9`), env)).toEqual({ ok: false, reason: "desechable" });
    const rows = await db().query("select ip_hash, email_hash from app.signup_attempt order by id desc limit 5");
    expect(JSON.stringify(rows.rows)).not.toContain(ip);
    expect(JSON.stringify(rows.rows)).not.toContain("@ejemplo.cl");
  });

  it("cuentas nuevas: desechable, límite por IP y tope global", async () => {
    const { checkNewAccount, recordAttempt } = await import("./signup-guard");
    const ip = `10.7.${T % 200}.3`;
    expect(await checkNewAccount("x@yopmail.com", hdr(ip), {})).toEqual({ ok: false, reason: "desechable" });
    for (let i = 0; i < 2; i++) await recordAttempt("creada", { ip, email: `c${i}_${T}@ejemplo.cl` });
    expect((await checkNewAccount(`n_${T}@ejemplo.cl`, hdr(ip), { SIGNUP_MAX_PER_IP_DAY: "3", SIGNUP_MAX_PER_DAY: "100000" })).ok).toBe(true);
    expect(await checkNewAccount(`n_${T}@ejemplo.cl`, hdr(ip), { SIGNUP_MAX_PER_IP_DAY: "2", SIGNUP_MAX_PER_DAY: "100000" })).toEqual({ ok: false, reason: "limite_ip" });
    expect(await checkNewAccount(`n_${T}@ejemplo.cl`, hdr(`10.6.${T % 200}.4`), { SIGNUP_MAX_PER_DAY: "1" })).toEqual({ ok: false, reason: "limite_global" });
  });

  it("una prueba por persona: eliminar la cuenta y volver con una variante del correo no da otra prueba", async () => {
    const { claimTrial } = await import("./signup-guard");
    const { deleteAccount } = await import("./account");
    const { getAccess } = await import("./access");
    const { db } = await import("./db");
    const A = `trial_a_${T}`;
    const B = `trial_b_${T}`;
    ids.push(A, B);
    const mailA = `prueba.unica${T}@gmail.com`;
    await db().query(`insert into "user" (id, name, email, "emailVerified") values ($1, 'A', $2, true)`, [A, mailA]);
    expect(await claimTrial(A, mailA, new Date(), hdr("10.5.5.5"))).toBe(true);
    expect((await getAccess({ id: A, email: mailA, name: "A" } as never)).kind).toBe("trial");
    expect(await deleteAccount(A)).toBe(true);
    const mailB = `pruebaunica${T}+otra@gmail.com`;
    const created = new Date();
    await db().query(`insert into "user" (id, name, email, "emailVerified", "createdAt") values ($1, 'B', $2, true, $3)`, [B, mailB, created]);
    expect(await claimTrial(B, mailB, created, hdr("10.5.5.6"))).toBe(false);
    const b = await getAccess({ id: B, email: mailB, name: "B" } as never);
    expect(b.allowed).toBe(false);
    expect(b.kind).toBe("trial_over");
  });

  it("una cuenta existente eliminada (sin huella previa) también deja la huella al borrarse", async () => {
    const { emailHash } = await import("./signup-guard");
    const { deleteAccount } = await import("./account");
    const { db } = await import("./db");
    const C = `trial_c_${T}`;
    ids.push(C);
    const mailC = `vieja_${T}@ejemplo.cl`;
    await db().query(`insert into "user" (id, name, email, "emailVerified") values ($1, 'C', $2, true)`, [C, mailC]);
    expect(await deleteAccount(C)).toBe(true);
    expect((await db().query("select 1 from app.trial_ledger where email_hash = $1", [emailHash(mailC)])).rowCount).toBe(1);
  });
});

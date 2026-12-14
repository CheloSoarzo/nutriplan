import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { vi } from "vitest";
import { checkoutAllowed, checkoutPermitted, isTestCredential, paymentConfig, validSignature } from "./mercadopago";

describe("firma del webhook de Mercado Pago", () => {
  const secret = "secreto-de-prueba";
  const sign = (manifest: string) => createHmac("sha256", secret).update(manifest).digest("hex");
  it("acepta la firma correcta y rechaza las demás", () => {
    const v1 = sign("id:ord01abc;request-id:req-1;ts:1700000000;");
    const h = new Headers({ "x-signature": `ts=1700000000,v1=${v1}`, "x-request-id": "req-1" });
    expect(validSignature(h, "ORD01ABC", secret)).toBe(true);
    expect(validSignature(h, "ORD01ABD", secret)).toBe(false);
    expect(validSignature(h, "ORD01ABC", "otro")).toBe(false);
    expect(validSignature(h, "ORD01ABC", undefined)).toBe(false);
    expect(validSignature(new Headers(), "ORD01ABC", secret)).toBe(false);
  });
  it("sin salesEnabled ni MP_SANDBOX=1 no se abre un cobro aunque exista el token (fase E1)", () => {
    expect(checkoutAllowed(false, { MP_ACCESS_TOKEN: "TEST-x" })).toBe(false);
    expect(checkoutAllowed(false, { MP_ACCESS_TOKEN: "TEST-x", MP_SANDBOX: "1" })).toBe(true);
    expect(checkoutAllowed(true, { MP_ACCESS_TOKEN: "x" })).toBe(true);
    expect(checkoutAllowed(true, {})).toBe(false);
  });

  it("MP_SANDBOX=1 nunca abre un cobro con credenciales reales si salesEnabled=false (fase E)", async () => {
    const calls: string[] = [];
    const reply = (tags: string[] | null, status = 200) =>
      (async (u: string | URL | Request) => {
        calls.push(String(u));
        return new Response(JSON.stringify(tags ? { id: 1, tags } : {}), { status });
      }) as typeof fetch;
    const sandbox = (token: string) => ({ MP_ACCESS_TOKEN: token, MP_SANDBOX: "1" });
    // TEST- no necesita consultar a Mercado Pago.
    expect(await checkoutPermitted(false, sandbox("TEST-1"), reply(null))).toBe(true);
    expect(calls).toHaveLength(0);
    // APP_USR de cuenta de prueba: Mercado Pago la marca test_user.
    expect(await checkoutPermitted(false, sandbox("APP_USR-prueba"), reply(["normal", "test_user"]))).toBe(true);
    // APP_USR real, error de Mercado Pago o sin red: bloqueado.
    expect(await checkoutPermitted(false, sandbox("APP_USR-real"), reply(["normal"]))).toBe(false);
    expect(await checkoutPermitted(false, sandbox("APP_USR-err"), reply(["test_user"], 500))).toBe(false);
    const offline = (async () => {
      throw new Error("sin red");
    }) as typeof fetch;
    expect(await checkoutPermitted(false, sandbox("APP_USR-off"), offline)).toBe(false);
    expect(await isTestCredential({}, offline)).toBe(false);
    // Sin MP_SANDBOX ni ventas: ni se consulta.
    const before = calls.length;
    expect(await checkoutPermitted(false, { MP_ACCESS_TOKEN: "APP_USR-x" }, reply(["test_user"]))).toBe(false);
    expect(calls.length).toBe(before);
    // Ventas activas (decisión futura del propietario): credenciales de producción permitidas.
    expect(await checkoutPermitted(true, { MP_ACCESS_TOKEN: "APP_USR-real" }, reply(["normal"]))).toBe(true);
  });

  it("precio y días por defecto", () => {
    expect(paymentConfig({})).toMatchObject({ enabled: false, priceClp: 5000, days: 30 });
    expect(paymentConfig({ MP_ACCESS_TOKEN: "x", PLAN_PRICE_CLP: "4990" })).toMatchObject({ enabled: true, priceClp: 4990 });
  });
});

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite("cobro y activación con PostgreSQL (Mercado Pago simulado)", () => {
  const U = `mp_user_${Date.now()}`;
  const env = { MP_ACCESS_TOKEN: "TEST-token", BETTER_AUTH_URL: "https://eat4fun.cl" };
  const orders = new Map<string, Record<string, unknown>>();
  const calls: { url: string; body?: unknown }[] = [];
  const fakeFetch = (async (u: string, init: RequestInit) => {
    calls.push({ url: u, body: init.body ? JSON.parse(String(init.body)) : undefined });
    if (init.method === "POST") {
      const b = JSON.parse(String(init.body));
      const o = { id: `ORD${orders.size + 1}`, status: "created", total_amount: b.total_amount, external_reference: b.external_reference, checkout_url: "https://www.mercadopago.cl/checkout/v1/redirect?order_id=x" };
      orders.set(o.id, o);
      return new Response(JSON.stringify(o), { status: 201 });
    }
    const id = u.split("/").pop()!;
    return orders.has(id) ? new Response(JSON.stringify(orders.get(id))) : new Response("{}", { status: 404 });
  }) as unknown as typeof fetch;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    const { db } = await import("./db");
    // Restos anonimizados de ejecuciones anteriores (migración 009 conserva pagos al borrar la cuenta de prueba).
    await db().query(`delete from app.payment where user_id is null and provider_order_id like 'ORD%'`);
    await db().query(
      `insert into "user" (id, name, email, "emailVerified", "createdAt") values ($1, $1, $1 || '@ejemplo.cl', true, now() - interval '30 days')`,
      [U],
    );
  });
  afterAll(async () => {
    const { db, closeDb } = await import("./db");
    // Desde la migración 009 los pagos se conservan anonimizados al borrar la cuenta: se limpian los de la prueba.
    await db().query(`delete from app.payment where user_id = $1`, [U]);
    await db().query(`delete from "user" where id = $1`, [U]);
    await closeDb();
    delete process.env.DATABASE_URL;
  });

  it("crea la orden, activa 30 días al pagarse y no suma dos veces", async () => {
    const { createCheckout, syncOrder } = await import("./mercadopago");
    const { getAccess } = await import("./access");
    const user = { id: U, email: `${U}@ejemplo.cl`, name: U };
    expect((await getAccess(user)).allowed).toBe(false);

    const link = await createCheckout(user, env, fakeFetch);
    expect(link).toContain("mercadopago.cl/checkout");
    const sent = calls[0].body as Record<string, any>;
    expect(sent).toMatchObject({ type: "online", total_amount: "5000", payer: { email: `${U}@ejemplo.cl` } });
    expect(sent.config.online.success_url).toBe("https://eat4fun.cl/cuenta/pago");

    expect(await syncOrder("ORD1", env, fakeFetch)).toBe("created");
    expect((await getAccess(user)).allowed).toBe(false);

    orders.get("ORD1")!.status = "processed";
    expect(await syncOrder("ORD1", env, fakeFetch)).toBe("paid");
    const a = await getAccess(user);
    expect(a).toMatchObject({ allowed: true, kind: "paid" });
    const until = a.until!.getTime();
    expect(await syncOrder("ORD1", env, fakeFetch)).toBe("paid");
    expect((await getAccess(user)).until!.getTime()).toBe(until);
  });

  // Fase E3 (validación comercial en sandbox, sin cobros reales): avisos repetidos, simultáneos y fuera de orden.
  it("avisos simultáneos del mismo pago activan una sola vez y quedan en el registro de auditoría", async () => {
    const { createCheckout, syncOrder } = await import("./mercadopago");
    const { getAccess } = await import("./access");
    const { db } = await import("./db");
    const user = { id: U, email: `${U}@ejemplo.cl`, name: U };
    const before = (await getAccess(user)).until!.getTime();
    await createCheckout(user, env, fakeFetch);
    const id = `ORD${orders.size}`;
    orders.get(id)!.status = "processed";
    const all = await Promise.all(Array.from({ length: 8 }, () => syncOrder(id, env, fakeFetch)));
    expect(all.every((x) => x === "paid")).toBe(true);
    const after = (await getAccess(user)).until!.getTime();
    // Renovación: los 30 días se suman sobre el vencimiento vigente, una sola vez.
    expect(Math.round((after - before) / 86_400_000)).toBe(30);
    const log = await db().query(
      "select actor, action, result from app.admin_audit where target_user_id = $1 and actor = 'sistema:mercadopago' order by id",
      [U],
    );
    expect(log.rows.length).toBe(2); // ORD1 y este pago; los 7 avisos repetidos no suman filas
    expect(log.rows.every((r) => r.action === "habilitar_dias" && r.result === "ok")).toBe(true);
  });

  it("un aviso atrasado («created») después de pagado no deshace el pago; orden desconocida o id inválido no cambian nada", async () => {
    const { syncOrder } = await import("./mercadopago");
    const { db } = await import("./db");
    orders.get("ORD1")!.status = "created";
    expect(await syncOrder("ORD1", env, fakeFetch)).toBe("created");
    const r = await db().query("select status from app.payment where provider_order_id = 'ORD1'");
    expect(r.rows[0].status).toBe("paid");
    orders.get("ORD1")!.status = "processed";
    // Orden que Mercado Pago no conoce: error (el webhook responde 500 y Mercado Pago reintenta); no toca nada.
    await expect(syncOrder("ORD999", env, fakeFetch)).rejects.toThrow(/404/);
    await expect(syncOrder("../../users/me", env, fakeFetch)).resolves.toBe("unknown");
  });

  it("un reembolso descuenta una sola vez los días de ese pago y queda auditado (apertura pública)", async () => {
    const { syncOrder, reconcileAllPayments } = await import("./mercadopago");
    const { getAccess } = await import("./access");
    const { db } = await import("./db");
    const user = { id: U, email: `${U}@ejemplo.cl`, name: U };
    const before = (await getAccess(user)).until!.getTime();
    orders.get("ORD1")!.status = "refunded";
    expect(await syncOrder("ORD1", env, fakeFetch)).toBe("refunded");
    expect((await db().query("select status from app.payment where provider_order_id = 'ORD1'")).rows[0].status).toBe("refunded");
    const after = (await getAccess(user)).until!.getTime();
    expect(Math.round((before - after) / 86_400_000)).toBe(30);
    // Avisos o conciliaciones repetidas no descuentan de nuevo.
    expect(await syncOrder("ORD1", env, fakeFetch)).toBe("refunded");
    await reconcileAllPayments(env, fakeFetch);
    expect((await getAccess(user)).until!.getTime()).toBe(after);
    expect((await getAccess(user)).allowed).toBe(true); // le quedan los días del otro pago
    const log = await db().query("select result from app.admin_audit where target_user_id = $1 and action = 'descontar_reembolso'", [U]);
    expect(log.rows).toEqual([{ result: "ok" }]);
  });

  it("la conciliación global activa un pago aprobado cuyo aviso no llegó (sin webhook)", async () => {
    const { createCheckout, reconcileAllPayments } = await import("./mercadopago");
    const { getAccess } = await import("./access");
    const user = { id: U, email: `${U}@ejemplo.cl`, name: U };
    const before = (await getAccess(user)).until!.getTime();
    await createCheckout(user, env, fakeFetch);
    orders.get(`ORD${orders.size}`)!.status = "processed";
    const r = await reconcileAllPayments(env, fakeFetch);
    expect(r.pagadas).toBe(1);
    expect(r.errores).toBe(0);
    expect(Math.round(((await getAccess(user)).until!.getTime() - before) / 86_400_000)).toBe(30);
  });

  it("no activa si el monto pagado no coincide", async () => {
    const { createCheckout, syncOrder } = await import("./mercadopago");
    await createCheckout({ id: U, email: `${U}@ejemplo.cl` }, env, fakeFetch);
    Object.assign(orders.get("ORD2")!, { status: "processed", total_amount: "10" });
    expect(await syncOrder("ORD2", env, fakeFetch)).not.toBe("paid");
  });

  it("si la activación falla después de marcar el pago, el pago vuelve atrás y el reintento lo activa (A2)", async () => {
    const { createCheckout, syncOrder } = await import("./mercadopago");
    const { getAccess } = await import("./access");
    const access = await import("./access");
    const { db } = await import("./db");
    const C = `${U}_c`;
    await db().query(`insert into "user" (id, name, email, "emailVerified", "createdAt") values ($1, $1, $1 || '@ejemplo.cl', true, now() - interval '30 days')`, [C]);
    try {
      await createCheckout({ id: C, email: `${C}@ejemplo.cl` }, env, fakeFetch);
      const oc = [...orders.keys()].pop()!;
      orders.get(oc)!.status = "processed";
      const spy = vi.spyOn(access, "changeAccess").mockRejectedValueOnce(new Error("falla simulada"));
      await expect(syncOrder(oc, env, fakeFetch)).rejects.toThrow("falla simulada");
      spy.mockRestore();
      const st = await db().query("select status from app.payment where provider_order_id = $1", [oc]);
      expect(st.rows[0].status).not.toBe("paid");
      expect(await syncOrder(oc, env, fakeFetch)).toBe("paid");
      expect((await getAccess({ id: C, email: "", name: C })).kind).toBe("paid");
    } finally {
      await db().query(`delete from app.payment where user_id = $1`, [C]);
      await db().query(`delete from "user" where id = $1`, [C]);
    }
  });

  // A2 (13/12/2026): recuperación de un pago aprobado cuando se pierden la vuelta y el aviso; nunca activa a otra persona.
  it("al abrir /cuenta se recupera un pago aprobado propio; nunca se activa la cuenta de otra persona", async () => {
    const { createCheckout, syncOrder, reconcileUserPayments, returnStatusFor } = await import("./mercadopago");
    const { getAccess } = await import("./access");
    const { db } = await import("./db");
    const A = `${U}_a`, B = `${U}_b`;
    for (const id of [A, B])
      await db().query(`insert into "user" (id, name, email, "emailVerified", "createdAt") values ($1, $1, $1 || '@ejemplo.cl', true, now() - interval '30 days')`, [id]);
    try {
      const last = () => [...orders.keys()].pop()!;
      await createCheckout({ id: A, email: `${A}@ejemplo.cl` }, env, fakeFetch);
      const oa = last();
      await createCheckout({ id: B, email: `${B}@ejemplo.cl` }, env, fakeFetch);
      const ob = last();
      orders.get(oa)!.status = "processed";
      orders.get(ob)!.status = "processed";
      // Sin vuelta ni aviso: ambas siguen bloqueadas.
      expect((await getAccess({ id: A, email: "", name: A })).allowed).toBe(false);
      // A abre /cuenta: solo se concilian SUS órdenes.
      expect(await reconcileUserPayments(A, env, fakeFetch)).toBe(1);
      expect((await getAccess({ id: A, email: "", name: A })).kind).toBe("paid");
      expect((await getAccess({ id: B, email: "", name: B })).allowed).toBe(false);
      // Volver con el order_id de otra persona en la URL no activa a quien vuelve: activa al que pagó.
      expect(await syncOrder(ob, env, fakeFetch)).toBe("paid");
      expect((await getAccess({ id: B, email: "", name: B })).kind).toBe("paid");
      // La vuelta solo informa «pago recibido» sobre órdenes propias (hallazgo del sandbox real).
      expect(await returnStatusFor(ob, A, env, fakeFetch)).toBe("pendiente");
      expect(await returnStatusFor(oa, A, env, fakeFetch)).toBe("ok");
      // Sin token no consulta nada.
      expect(await reconcileUserPayments(A, {}, fakeFetch)).toBe(0);
    } finally {
      await db().query(`delete from app.payment where user_id = any($1)`, [[A, B]]);
      await db().query(`delete from "user" where id = any($1)`, [[A, B]]);
    }
  });
});

import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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

  it("no activa si el monto pagado no coincide", async () => {
    const { createCheckout, syncOrder } = await import("./mercadopago");
    await createCheckout({ id: U, email: `${U}@ejemplo.cl` }, env, fakeFetch);
    Object.assign(orders.get("ORD2")!, { status: "processed", total_amount: "10" });
    expect(await syncOrder("ORD2", env, fakeFetch)).not.toBe("paid");
  });
});

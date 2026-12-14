// Cobro en línea con Mercado Pago (Checkout Pro, API de Orders). El servidor crea la orden, Mercado Pago avisa
// por webhook y el servidor CONSULTA la orden con su propio token antes de activar: nunca confía solo en el aviso.
// Nada de datos de tarjeta pasa por eat4fun.
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { changeAccess } from "./access";
import { systemActor } from "./admin-audit";

type Env = Record<string, string | undefined>;
const API = "https://api.mercadopago.com";

export function paymentConfig(env: Env = process.env) {
  const price = Number(env.PLAN_PRICE_CLP);
  const days = Number(env.PLAN_DAYS);
  return {
    enabled: !!env.MP_ACCESS_TOKEN,
    priceClp: Number.isFinite(price) && price > 0 ? Math.round(price) : 5000,
    days: Number.isFinite(days) && days > 0 ? Math.round(days) : 30,
    baseUrl: (env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  };
}

/**
 * Fase E1: el cobro en línea solo se ofrece si la configuración comercial tiene salesEnabled (hoy false por
 * decisión del propietario) o si el entorno declara explícitamente MP_SANDBOX=1 (pruebas con credenciales de
 * prueba). Tener MP_ACCESS_TOKEN ya no basta para abrir un cobro.
 */
export function checkoutAllowed(salesEnabled: boolean, env: Env = process.env) {
  return !!env.MP_ACCESS_TOKEN && (salesEnabled || env.MP_SANDBOX === "1");
}

type Fetch = typeof fetch;

const testCredentialCache = new Map<string, { ok: boolean; until: number }>();

/**
 * ¿El token es de prueba? «TEST-…» lo es. Un token «APP_USR-…» puede ser de producción o de una cuenta de prueba
 * de Mercado Pago: solo se acepta si Mercado Pago dice que la cuenta tiene la etiqueta «test_user». Ante cualquier
 * duda (error, sin red, respuesta inesperada) se considera NO de prueba. Se recuerda 1 hora por token (en memoria,
 * por su huella, nunca el token).
 */
export async function isTestCredential(env: Env = process.env, fetchImpl: Fetch = fetch, now = Date.now()): Promise<boolean> {
  const token = env.MP_ACCESS_TOKEN ?? "";
  if (!token) return false;
  if (token.startsWith("TEST-")) return true;
  const key = createHmac("sha256", "e4f-mp-cache").update(token).digest("hex");
  const hit = testCredentialCache.get(key);
  if (hit && hit.until > now) return hit.ok;
  let ok = false;
  try {
    const me = await mp("/users/me", { method: "GET" }, env, fetchImpl);
    ok = Array.isArray(me?.tags) && me.tags.includes("test_user");
  } catch {
    ok = false;
  }
  testCredentialCache.set(key, { ok, until: now + (ok ? 3_600_000 : 60_000) });
  return ok;
}

/**
 * Fase E (pedido del propietario): con salesEnabled=false, MP_SANDBOX=1 nunca permite iniciar un cobro con
 * credenciales reales. Solo con salesEnabled=true se aceptan credenciales de producción.
 */
export async function checkoutPermitted(salesEnabled: boolean, env: Env = process.env, fetchImpl: Fetch = fetch): Promise<boolean> {
  if (!checkoutAllowed(salesEnabled, env)) return false;
  if (salesEnabled) return true;
  const ok = await isTestCredential(env, fetchImpl);
  if (!ok) console.error("[pagos] MP_SANDBOX=1 con credenciales que no son de prueba: cobro bloqueado");
  return ok;
}

async function mp(path: string, init: RequestInit, env: Env, fetchImpl: Fetch) {
  const token = env.MP_ACCESS_TOKEN;
  if (!token) throw new Error("Falta MP_ACCESS_TOKEN");
  const res = await fetchImpl(`${API}${path}`, {
    ...init,
    headers: {
      accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Mercado Pago respondió ${res.status}`);
  return res.json();
}

/** Crea la orden y devuelve la URL a la que se envía a la persona para pagar. */
export async function createCheckout(
  user: { id: string; email: string },
  env: Env = process.env,
  fetchImpl: Fetch = fetch,
): Promise<string> {
  const cfg = paymentConfig(env);
  const ref = `e4f_${randomUUID()}`;
  const amount = cfg.priceClp.toFixed(0);
  await db().query(
    "insert into app.payment (user_id, external_reference, amount_clp, days) values ($1, $2, $3, $4)",
    [user.id, ref, cfg.priceClp, cfg.days],
  );
  const order = await mp(
    "/v1/orders",
    {
      method: "POST",
      headers: { "X-Idempotency-Key": ref },
      body: JSON.stringify({
        type: "online",
        processing_mode: "manual",
        total_amount: amount,
        external_reference: ref,
        description: `eat4fun · ${cfg.days} días`,
        payer: { email: user.email },
        items: [{ title: `eat4fun · ${cfg.days} días`, unit_price: amount, quantity: 1 }],
        config: {
          online: {
            success_url: `${cfg.baseUrl}/cuenta/pago`,
            failure_url: `${cfg.baseUrl}/cuenta/pago`,
            pending_url: `${cfg.baseUrl}/cuenta/pago`,
            auto_return: "all",
          },
        },
      }),
    },
    env,
    fetchImpl,
  );
  if (!order?.id || !order?.checkout_url) throw new Error("Mercado Pago no entregó la orden");
  await db().query("update app.payment set provider_order_id = $2, provider_status = $3 where external_reference = $1", [
    ref,
    String(order.id),
    String(order.status ?? ""),
  ]);
  return String(order.checkout_url);
}

/**
 * Consulta la orden en Mercado Pago y, si está pagada por el monto esperado, activa la cuenta una sola vez.
 * Devuelve el estado guardado. Sirve para el webhook y para la vuelta del navegador.
 */
export async function syncOrder(
  orderId: string,
  env: Env = process.env,
  fetchImpl: Fetch = fetch,
): Promise<"paid" | "created" | "failed" | "refunded" | "unknown"> {
  if (!/^[\w-]{1,64}$/.test(orderId)) return "unknown";
  const order = await mp(`/v1/orders/${encodeURIComponent(orderId)}`, { method: "GET" }, env, fetchImpl);
  const ref = String(order?.external_reference ?? "");
  const pool = db();
  const row = (
    await pool.query<{ user_id: string | null; amount_clp: number; days: number; status: string }>(
      "select user_id, amount_clp, days, status from app.payment where external_reference = $1",
      [ref],
    )
  ).rows[0];
  if (!row) return "unknown";
  const st = String(order.status ?? "");
  const paidOk = st === "processed" && Math.round(Number(order.total_amount)) === row.amount_clp;
  if (paidOk) {
    // Solo la primera vez que pasa a pagado suma días (idempotente ante avisos repetidos).
    const upd = await pool.query(
      "update app.payment set status = 'paid', paid_at = now(), provider_status = $2, provider_order_id = coalesce(provider_order_id, $3) where external_reference = $1 and status <> 'paid' returning id",
      [ref, st, String(order.id)],
    );
    // Si la cuenta ya se eliminó, el pago queda registrado (anonimizado) y no hay acceso que activar.
    if (upd.rowCount && row.user_id) {
      try {
        await changeAccess(row.user_id, { type: "activate", days: row.days }, systemActor("mercadopago"));
      } catch (e) {
        // A2: si la activación falla, el pago no puede quedar «paid» sin días (ni el reintento del aviso ni la
        // conciliación lo volverían a activar). Se devuelve a su estado anterior y el error hace reintentar.
        await pool.query("update app.payment set status = $2, paid_at = null where external_reference = $1 and status = 'paid'", [ref, row.status]);
        throw e;
      }
    }
    return "paid";
  }
  const mapped = st === "refunded" ? "refunded" : ["failed", "canceled", "expired"].includes(st) ? "failed" : "created";
  if (mapped === "refunded") {
    // Reembolso: solo la primera vez que un pago «paid» pasa a «refunded» se descuentan sus días (idempotente).
    const upd = await pool.query(
      "update app.payment set status = 'refunded', provider_status = $2 where external_reference = $1 and status <> 'refunded' returning id",
      [ref, st],
    );
    if (upd.rowCount && row.status === "paid" && row.user_id) {
      try {
        await changeAccess(row.user_id, { type: "refund", days: row.days }, systemActor("mercadopago"));
      } catch (e) {
        // Igual que al activar: si no se pudo descontar, el pago vuelve a «paid» para que el reintento lo haga.
        await pool.query("update app.payment set status = 'paid' where external_reference = $1 and status = 'refunded'", [ref]);
        throw e;
      }
    }
    return "refunded";
  }
  if (row.status !== "paid")
    await pool.query("update app.payment set status = $2, provider_status = $3 where external_reference = $1", [ref, mapped, st]);
  return mapped;
}

/**
 * A2 (13/12/2026): si la vuelta desde Mercado Pago falla Y el aviso no llega, el pago aprobado quedaba «created» para
 * siempre. Al abrir /cuenta se consultan a Mercado Pago las órdenes propias pendientes de los últimos 7 días (máx. 3)
 * y se activan si están pagadas por el monto esperado. Solo órdenes de ESTA persona; nunca confía en el navegador.
 */
export async function reconcileUserPayments(userId: string, env: Env = process.env, fetchImpl: Fetch = fetch): Promise<number> {
  if (!env.MP_ACCESS_TOKEN) return 0;
  const r = await db().query<{ provider_order_id: string }>(
    `select provider_order_id from app.payment where user_id = $1 and status = 'created' and provider_order_id is not null
      and created_at > now() - interval '7 days' order by created_at desc limit 3`,
    [userId],
  );
  let paid = 0;
  for (const { provider_order_id } of r.rows) {
    try {
      if ((await syncOrder(provider_order_id, env, fetchImpl)) === "paid") paid++;
    } catch (e) {
      console.error("[pagos] conciliación:", (e as Error).message);
    }
  }
  return paid;
}

/**
 * Conciliación global (sin depender del aviso de Mercado Pago): revisa órdenes «created» de los últimos 7 días y
 * pagos «paid» de los últimos 60 días (para detectar reembolsos). Máximo `limit` órdenes por corrida. La llama
 * /api/ops/conciliar-pagos (vigilancia, una vez por hora). Devuelve conteos, sin datos personales.
 */
export async function reconcileAllPayments(env: Env = process.env, fetchImpl: Fetch = fetch, limit = 40) {
  const out = { revisadas: 0, pagadas: 0, reembolsadas: 0, fallidas: 0, errores: 0 };
  if (!env.MP_ACCESS_TOKEN) return out;
  const r = await db().query<{ provider_order_id: string; status: string }>(
    `(select provider_order_id, status from app.payment where status = 'created' and provider_order_id is not null
       and created_at > now() - interval '7 days' order by created_at desc limit $1)
     union all
     (select provider_order_id, status from app.payment where status = 'paid' and provider_order_id is not null
       and paid_at > now() - interval '60 days' order by paid_at desc limit $1)`,
    [limit],
  );
  for (const p of r.rows) {
    out.revisadas++;
    try {
      const st = await syncOrder(p.provider_order_id, env, fetchImpl);
      if (st === "paid" && p.status !== "paid") out.pagadas++;
      else if (st === "refunded") out.reembolsadas++;
      else if (st === "failed") out.fallidas++;
    } catch {
      out.errores++;
    }
  }
  return out;
}

/**
 * Firma del webhook (cabecera x-signature "ts=...,v1=..."): HMAC-SHA256 con MP_WEBHOOK_SECRET sobre
 * "id:{data.id};request-id:{x-request-id};ts:{ts};". Sin secreto configurado, se rechaza.
 */
export function validSignature(
  headers: Headers,
  dataId: string,
  secret: string | undefined,
): boolean {
  if (!secret) return false;
  const sig = headers.get("x-signature") ?? "";
  const reqId = headers.get("x-request-id") ?? "";
  const parts = Object.fromEntries(
    sig.split(",").map((p) => p.trim().split("=", 2) as [string, string]),
  );
  if (!parts.ts || !parts.v1) return false;
  const id = /^[a-z0-9]+$/i.test(dataId) ? dataId.toLowerCase() : dataId;
  let manifest = `id:${id};`;
  if (reqId) manifest += `request-id:${reqId};`;
  manifest += `ts:${parts.ts};`;
  const expected = createHmac("sha256", secret).update(manifest).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(parts.v1);
  return a.length === b.length && timingSafeEqual(a, b);
}

export type PaymentListItem = { at: string; amount: number; days: number; status: string };

export async function userPayments(userId: string): Promise<PaymentListItem[]> {
  const r = await db().query<{ created_at: Date; amount_clp: number; days: number; status: string }>(
    "select created_at, amount_clp, days, status from app.payment where user_id = $1 and status <> 'created' order by created_at desc limit 12",
    [userId],
  );
  return r.rows.map((x) => ({ at: x.created_at.toISOString(), amount: x.amount_clp, days: x.days, status: x.status }));
}

/** Vuelta desde Mercado Pago: sincroniza la orden, pero solo informa su estado a su dueño (A2: una orden ajena no
 * debe mostrar «Pago recibido» a quien vuelve con ella). */
export async function returnStatusFor(
  orderId: string,
  userId: string,
  env: Env = process.env,
  fetchImpl: Fetch = fetch,
): Promise<"ok" | "rechazado" | "pendiente"> {
  const r = await syncOrder(orderId, env, fetchImpl);
  const own = await db().query("select 1 from app.payment where provider_order_id = $1 and user_id = $2", [orderId, userId]);
  if (!own.rowCount) return "pendiente";
  return r === "paid" ? "ok" : r === "failed" ? "rechazado" : "pendiente";
}

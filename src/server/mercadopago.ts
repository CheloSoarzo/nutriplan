// Cobro en línea con Mercado Pago (Checkout Pro, API de Orders). El servidor crea la orden, Mercado Pago avisa
// por webhook y el servidor CONSULTA la orden con su propio token antes de activar: nunca confía solo en el aviso.
// Nada de datos de tarjeta pasa por eat4fun.
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { changeAccess } from "./access";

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
    if (upd.rowCount && row.user_id) await changeAccess(row.user_id, { type: "activate", days: row.days }, "mercadopago");
    return "paid";
  }
  const mapped = st === "refunded" ? "refunded" : ["failed", "canceled", "expired"].includes(st) ? "failed" : "created";
  if (row.status !== "paid" || mapped === "refunded")
    await pool.query("update app.payment set status = $2, provider_status = $3 where external_reference = $1", [ref, mapped, st]);
  return mapped;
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

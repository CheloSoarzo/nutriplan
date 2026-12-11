// Webhook de Mercado Pago. Valida la firma, consulta la orden con el token del servidor y activa si está pagada.
// Responde 200 rápido a avisos que no son de órdenes para que Mercado Pago no reintente.
import { syncOrder, validSignature } from "@/server/mercadopago";

export async function POST(request: Request) {
  const url = new URL(request.url);
  let body: { type?: string; action?: string; data?: { id?: string } } = {};
  try {
    body = await request.json();
  } catch {}
  const type = url.searchParams.get("type") ?? body.type ?? "";
  const dataId = url.searchParams.get("data.id") ?? body.data?.id ?? "";
  if (type !== "order" || !dataId) return new Response(null, { status: 200 });
  if (!validSignature(request.headers, dataId, process.env.MP_WEBHOOK_SECRET))
    return new Response(null, { status: 401 });
  try {
    await syncOrder(dataId);
    return new Response(null, { status: 200 });
  } catch (e) {
    console.error("[pagos] webhook:", (e as Error).message);
    return new Response(null, { status: 500 });
  }
}

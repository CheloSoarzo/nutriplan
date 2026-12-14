// POST /api/ops/conciliar-pagos — conciliación de pagos con Mercado Pago (órdenes pendientes y reembolsos), para la
// vigilancia del servidor (una vez por hora). Exige E4F_OPS_TOKEN en x-e4f-ops; sin token configurado responde 404.
// Responde solo conteos. Funciona aunque el aviso (webhook) de Mercado Pago no esté configurado.
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { reconcileAllPayments } from "@/server/mercadopago";

export const dynamic = "force-dynamic";

function tokenOk(given: string | null, expected: string) {
  const a = Buffer.from(given ?? "");
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const expected = process.env.E4F_OPS_TOKEN ?? "";
  if (expected.length < 24 || !tokenOk(request.headers.get("x-e4f-ops"), expected)) return new NextResponse(null, { status: 404 });
  const r = await reconcileAllPayments();
  return NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });
}

// GET /api/ops/presupuesto-ia — nivel de uso del presupuesto GLOBAL de IA para la vigilancia del servidor (avisos al
// 50, 75 y 90 %). Sin sesión, pero exige el token E4F_OPS_TOKEN en la cabecera x-e4f-ops. Sin token configurado
// responde 404. Solo cifras agregadas: nada de personas.
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { budgetStatus } from "@/server/budget";

export const dynamic = "force-dynamic";

function tokenOk(given: string | null, expected: string) {
  const a = Buffer.from(given ?? "");
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(request: Request) {
  const expected = process.env.E4F_OPS_TOKEN ?? "";
  if (expected.length < 24) return new NextResponse(null, { status: 404 });
  if (!tokenOk(request.headers.get("x-e4f-ops"), expected)) return new NextResponse(null, { status: 404 });
  const s = await budgetStatus();
  return NextResponse.json(
    { mes: s.mes, nivel: s.alerta_nivel, usado_pct: s.usado_pct, tope_usd: s.tope_usd, bloqueado: s.bloqueado },
    { headers: { "Cache-Control": "no-store" } },
  );
}

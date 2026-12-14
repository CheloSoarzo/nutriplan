// GET /api/health — estado para el monitoreo (fase E2). Sin sesión y sin datos de personas: versión, entorno y si la
// base responde. Lo consulta un monitor externo o el cron del servidor para avisar caídas.
import { NextResponse } from "next/server";
import pkg from "../../../../package.json";

export const dynamic = "force-dynamic";

export async function GET() {
  let database: "ok" | "error" | "sin_base" = "sin_base";
  if (process.env.DATABASE_URL) {
    try {
      const { db } = await import("@/server/db");
      await db().query("select 1");
      database = "ok";
    } catch {
      database = "error";
    }
  }
  const ok = database !== "error";
  return NextResponse.json(
    { ok, version: pkg.version, staging: process.env.E4F_STAGING === "1", database },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}

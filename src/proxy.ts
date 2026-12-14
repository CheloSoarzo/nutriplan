// Modo mantenimiento (fase E, plan de migración): con E4F_MAINTENANCE=1 el servidor rechaza toda escritura
// (POST, PUT, PATCH, DELETE, también acciones de servidor, inicio de sesión y avisos de Mercado Pago, que se reintentan)
// con 503 y Retry-After. Las lecturas siguen funcionando. La garantía fuerte está en la base de datos
// (default_transaction_read_only para eat4fun_web, ver docs/fase-e/PLAN_MIGRACION_SANTIAGO.md); esto evita errores feos.
import { NextResponse, type NextRequest } from "next/server";

const READ = new Set(["GET", "HEAD", "OPTIONS"]);

export function maintenanceBlocks(method: string, env: Record<string, string | undefined> = process.env) {
  return env.E4F_MAINTENANCE === "1" && !READ.has(method.toUpperCase());
}

export function proxy(request: NextRequest) {
  if (!maintenanceBlocks(request.method)) return NextResponse.next();
  return NextResponse.json(
    { error: "eat4fun está en mantenimiento por unos minutos. Tus datos están a salvo; intenta de nuevo pronto." },
    { status: 503, headers: { "Retry-After": "300", "Cache-Control": "no-store" } },
  );
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };

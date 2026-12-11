// GET /api/metrics — panel de consumo de IA: uso, costo por usuario y presupuesto. Sin contenido de conversaciones.
// Solo administradores (ADMIN_EMAILS). En desarrollo, si ADMIN_EMAILS está vacío, cualquier sesión puede verlo.
import { getProvider } from "@/ai/providers";
import { PRICES } from "@/ai/pricing";
import { budgetStatus } from "@/server/budget";
import { readMetrics, summarize } from "@/server/metrics";
import { currentUser, isAdmin } from "@/server/auth";
import { privateJson, unauthorized } from "@/server/session";

export async function GET(request: Request) {
  const user = await currentUser(request.headers);
  if (!user) return unauthorized();
  const openInDev =
    process.env.NODE_ENV !== "production" && !process.env.ADMIN_EMAILS;
  if (!openInDev && !isAdmin(user))
    return privateJson({ error: "Solo administración" }, { status: 403 });
  const p = await getProvider();
  return privateJson({
    ...summarize(await readMetrics()),
    presupuesto: await budgetStatus(),
    proveedor: { id: p.id, modelo: p.model ?? null, fotos: !!p.vision },
    tabla_precios: PRICES,
  });
}

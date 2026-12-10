// GET /api/metrics — panel de consumo de IA: uso, costo por usuario y presupuesto. Sin contenido de conversaciones.
// En producción queda apagado hasta tener roles de administrador (Etapa B).
import { getProvider } from "@/ai/providers";
import { PRICES } from "@/ai/pricing";
import { budgetStatus } from "@/server/budget";
import { readMetrics, summarize } from "@/server/metrics";
import { privateJson } from "@/server/session";

export async function GET() {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.AI_METRICS_ENABLED !== "1"
  )
    return privateJson({ error: "No disponible" }, { status: 404 });
  const p = await getProvider();
  return privateJson({
    ...summarize(await readMetrics()),
    presupuesto: await budgetStatus(),
    proveedor: { id: p.id, modelo: p.model ?? null, fotos: !!p.vision },
    tabla_precios: PRICES,
  });
}

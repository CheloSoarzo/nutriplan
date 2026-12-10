// GET /api/metrics — resumen de uso del asistente para estimar el costo por suscriptor. Sin contenido de conversaciones.
// En producción queda apagado hasta tener roles de administrador (Etapa B).
import { readMetrics, summarize } from "@/server/metrics";
import { privateJson } from "@/server/session";

export async function GET() {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.AI_METRICS_ENABLED !== "1"
  )
    return privateJson({ error: "No disponible" }, { status: 404 });
  return privateJson(summarize(await readMetrics()));
}

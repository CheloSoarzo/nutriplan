// Métricas de uso del asistente (requisito 5): tokens, latencia, errores y llamadas por usuario.
// Nunca se guarda el contenido de la conversación; el usuario va como hash corto.
import { createHash } from "node:crypto";
import type { CallStats } from "@/ai/orchestrator";
import { appendLine, readLines } from "./store";

export type MetricLine = Omit<CallStats, "tools"> & {
  at: string;
  user: string;
  tools: string[];
  limited?: boolean;
};
const FILE = "metrics.jsonl";

export const userHash = (userId: string) =>
  createHash("sha256").update(`e4f:${userId}`).digest("hex").slice(0, 12);

export async function recordMetric(
  userId: string,
  stats: CallStats,
  extra: { limited?: boolean } = {},
) {
  const line: MetricLine = {
    ...stats,
    at: new Date().toISOString(),
    user: userHash(userId),
    ...extra,
  };
  await appendLine(FILE, line);
}

export type MetricsSummary = {
  desde: string | null;
  solicitudes: number;
  llamadas_al_modelo: number;
  tokens_entrada: number;
  tokens_salida: number;
  latencia_promedio_ms: number;
  latencia_p95_ms: number;
  por_modo: Record<string, number>;
  errores: Record<string, number>;
  /** Por qué se reemplazó una respuesta de la IA por la del motor. */
  motivos_respaldo: Record<string, number>;
  limitadas: number;
  usuarios: number;
  por_usuario: { usuario: string; solicitudes: number; tokens: number }[];
  /** Estimación con los precios que pongas en .env.local (USD por millón de tokens). 0 si no hay precios. */
  costo_estimado_usd: number;
  costo_por_usuario_mes_usd: number | null;
  precios_usd_por_millon: { entrada: number; salida: number };
};

export function summarize(
  lines: MetricLine[],
  env: Record<string, string | undefined> = process.env,
): MetricsSummary {
  const pin = Number(env.AI_PRICE_INPUT_PER_M) || 0;
  const pout = Number(env.AI_PRICE_OUTPUT_PER_M) || 0;
  const lat = lines.map((l) => l.latencyMs).sort((a, b) => a - b);
  const count = <K extends string>(f: (l: MetricLine) => K | undefined) =>
    lines.reduce<Record<string, number>>((acc, l) => {
      const k = f(l);
      if (k) acc[k] = (acc[k] ?? 0) + 1;
      return acc;
    }, {});
  const byUser = new Map<string, { solicitudes: number; tokens: number }>();
  for (const l of lines) {
    const u = byUser.get(l.user) ?? { solicitudes: 0, tokens: 0 };
    u.solicitudes++;
    u.tokens += l.promptTokens + l.completionTokens;
    byUser.set(l.user, u);
  }
  const tin = lines.reduce((a, l) => a + l.promptTokens, 0);
  const tout = lines.reduce((a, l) => a + l.completionTokens, 0);
  const cost = (tin * pin + tout * pout) / 1_000_000;
  const days = lines.length
    ? Math.max(
        1,
        (Date.parse(lines[lines.length - 1].at) - Date.parse(lines[0].at)) /
          86_400_000,
      )
    : 0;
  return {
    desde: lines[0]?.at ?? null,
    solicitudes: lines.length,
    llamadas_al_modelo: lines.reduce((a, l) => a + l.calls, 0),
    tokens_entrada: tin,
    tokens_salida: tout,
    latencia_promedio_ms: lat.length
      ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length)
      : 0,
    latencia_p95_ms: lat.length
      ? lat[Math.min(lat.length - 1, Math.floor(lat.length * 0.95))]
      : 0,
    por_modo: count((l) => l.mode),
    errores: count((l) =>
      l.error
        ? l.errorCode
          ? `${l.error} (${l.errorCode})`
          : l.error
        : undefined,
    ),
    motivos_respaldo: count((l) => l.fallback),
    limitadas: lines.filter((l) => l.limited).length,
    usuarios: byUser.size,
    por_usuario: [...byUser]
      .map(([usuario, v]) => ({ usuario, ...v }))
      .sort((a, b) => b.solicitudes - a.solicitudes),
    costo_estimado_usd: Math.round(cost * 10000) / 10000,
    costo_por_usuario_mes_usd:
      byUser.size && days
        ? Math.round((cost / byUser.size) * (30 / days) * 10000) / 10000
        : null,
    precios_usd_por_millon: { entrada: pin, salida: pout },
  };
}

export async function readMetrics(): Promise<MetricLine[]> {
  return readLines<MetricLine>(FILE);
}

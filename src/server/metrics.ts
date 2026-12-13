// Métricas de uso del asistente (requisito 5): tokens, latencia, errores y llamadas por usuario.
// Nunca se guarda el contenido de la conversación; el usuario va como hash corto.
import { createHash } from "node:crypto";
import type { CallStats } from "@/ai/orchestrator";
import { costUsd, priceFor, usdToClp } from "@/ai/pricing";
import { appendLine, readLines } from "./store";

export type MetricLine = Omit<CallStats, "tools"> & {
  at: string;
  user: string;
  tools: string[];
  limited?: boolean;
  /** Costo estimado de esta solicitud (USD), con el precio del modelo al momento de la llamada. */
  costUsd?: number;
  /** La solicitud traía una foto (la foto no se guarda). */
  image?: boolean;
  /** Solicitud repetida: se devolvió la respuesta anterior sin llamar al modelo. */
  duplicate?: boolean;
  /** Se respondió sin IA porque se llegó a un tope de presupuesto. */
  overBudget?: "proyecto" | "usuario" | "grupo";
};
const FILE = "metrics.jsonl";

export const userHash = (userId: string) =>
  createHash("sha256").update(`e4f:${userId}`).digest("hex").slice(0, 12);

export async function recordMetric(
  userId: string,
  stats: CallStats,
  extra: Pick<
    MetricLine,
    "limited" | "image" | "overBudget" | "duplicate"
  > = {},
): Promise<MetricLine> {
  const line: MetricLine = {
    ...stats,
    at: new Date().toISOString(),
    user: userHash(userId),
    costUsd:
      Math.round(
        costUsd(stats.model, stats.promptTokens, stats.completionTokens) * 1e8,
      ) / 1e8,
    ...extra,
  };
  if (process.env.DATABASE_URL) {
    const { asUser } = await import("./db");
    await asUser(userId, (c) =>
      c.query(
        "insert into app.ai_usage (user_id, user_hash, at, line) values ($1, $2, $3, $4)",
        [userId, line.user, line.at, line],
      ),
    );
  } else await appendLine(FILE, line);
  return line;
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
  fuera_de_presupuesto: number;
  fotos: number;
  usuarios: number;
  por_usuario: {
    usuario: string;
    solicitudes: number;
    tokens: number;
    costo_usd: number;
    costo_mes_clp: number | null;
  }[];
  por_modelo: {
    modelo: string;
    solicitudes: number;
    tokens: number;
    costo_usd: number;
  }[];
  por_dia: { dia: string; solicitudes: number; costo_usd: number }[];
  /** Conversaciones de texto frente a análisis de fotos. */
  por_tipo: {
    tipo: "conversacion" | "foto";
    solicitudes: number;
    tokens_entrada: number;
    tokens_salida: number;
    costo_usd: number;
    costo_promedio_usd: number | null;
  }[];
  duplicadas: number;
  /** Llamadas al modelo que fallaron; su costo se estima con los tokens de entrada. */
  llamadas_fallidas: number;
  /** Costo estimado con la tabla de precios (src/ai/pricing.ts) o los de .env.local. */
  costo_estimado_usd: number;
  costo_estimado_clp: number;
  costo_por_usuario_mes_usd: number | null;
  costo_por_usuario_mes_clp: number | null;
  costo_por_solicitud_usd: number | null;
  meta_usuario_mes_clp: number;
  dolar_referencial_clp: number;
  precios_usd_por_millon: { entrada: number; salida: number; fuente: string };
};

const r4 = (n: number) => Math.round(n * 10000) / 10000;

export function summarize(
  lines: MetricLine[],
  env: Record<string, string | undefined> = process.env,
): MetricsSummary {
  const clp = usdToClp(env);
  const costOf = (l: MetricLine) =>
    l.costUsd ?? costUsd(l.model, l.promptTokens, l.completionTokens, env);
  const lat = lines.map((l) => l.latencyMs).sort((a, b) => a - b);
  const count = <K extends string>(f: (l: MetricLine) => K | undefined) =>
    lines.reduce<Record<string, number>>((acc, l) => {
      const k = f(l);
      if (k) acc[k] = (acc[k] ?? 0) + 1;
      return acc;
    }, {});
  const group = (key: (l: MetricLine) => string) => {
    const map = new Map<
      string,
      {
        solicitudes: number;
        tokens: number;
        costo: number;
        first: number;
        last: number;
      }
    >();
    for (const l of lines) {
      const k = key(l);
      const t = Date.parse(l.at);
      const u = map.get(k) ?? {
        solicitudes: 0,
        tokens: 0,
        costo: 0,
        first: t,
        last: t,
      };
      u.solicitudes++;
      u.tokens += l.promptTokens + l.completionTokens;
      u.costo += costOf(l);
      u.first = Math.min(u.first, t);
      u.last = Math.max(u.last, t);
      map.set(k, u);
    }
    return map;
  };
  const byUser = group((l) => l.user);
  const kind = (l: MetricLine) =>
    (l.image ? "foto" : "conversacion") as "foto" | "conversacion";
  const porTipo = (["conversacion", "foto"] as const).map((tipo) => {
    const ls = lines.filter((l) => kind(l) === tipo);
    const c = ls.reduce((a, l) => a + costOf(l), 0);
    const withModel = ls.filter((l) => l.calls > 0).length;
    return {
      tipo,
      solicitudes: ls.length,
      tokens_entrada: ls.reduce((a, l) => a + l.promptTokens, 0),
      tokens_salida: ls.reduce((a, l) => a + l.completionTokens, 0),
      costo_usd: r4(c),
      costo_promedio_usd: withModel
        ? Math.round((c / withModel) * 1e6) / 1e6
        : null,
    };
  });
  const tin = lines.reduce((a, l) => a + l.promptTokens, 0);
  const tout = lines.reduce((a, l) => a + l.completionTokens, 0);
  const cost = lines.reduce((a, l) => a + costOf(l), 0);
  const days = lines.length
    ? Math.max(
        1,
        (Date.parse(lines[lines.length - 1].at) - Date.parse(lines[0].at)) /
          86_400_000,
      )
    : 0;
  const perUserMonth =
    byUser.size && days ? (cost / byUser.size) * (30 / days) : null;
  const lastModel = [...lines].reverse().find((l) => l.model)?.model;
  const price = priceFor(lastModel, env);
  const modelCalls = lines.filter((l) => l.calls > 0).length;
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
    fuera_de_presupuesto: lines.filter((l) => l.overBudget).length,
    fotos: lines.filter((l) => l.image).length,
    usuarios: byUser.size,
    por_usuario: [...byUser]
      .map(([usuario, v]) => {
        const d = Math.max(1, (v.last - v.first) / 86_400_000);
        return {
          usuario,
          solicitudes: v.solicitudes,
          tokens: v.tokens,
          costo_usd: r4(v.costo),
          costo_mes_clp: Math.round(v.costo * (30 / d) * clp * 10) / 10,
        };
      })
      .sort(
        (a, b) => b.costo_usd - a.costo_usd || b.solicitudes - a.solicitudes,
      ),
    por_modelo: [...group((l) => l.model ?? l.provider)]
      .map(([modelo, v]) => ({
        modelo,
        solicitudes: v.solicitudes,
        tokens: v.tokens,
        costo_usd: r4(v.costo),
      }))
      .sort((a, b) => b.solicitudes - a.solicitudes),
    por_dia: [...group((l) => l.at.slice(0, 10))]
      .map(([dia, v]) => ({
        dia,
        solicitudes: v.solicitudes,
        costo_usd: r4(v.costo),
      }))
      .sort((a, b) => b.dia.localeCompare(a.dia))
      .slice(0, 14),
    por_tipo: porTipo,
    duplicadas: lines.filter((l) => l.duplicate).length,
    llamadas_fallidas: lines.reduce((a, l) => a + (l.failedCalls ?? 0), 0),
    costo_estimado_usd: r4(cost),
    costo_estimado_clp: Math.round(cost * clp * 10) / 10,
    costo_por_usuario_mes_usd: perUserMonth == null ? null : r4(perUserMonth),
    costo_por_usuario_mes_clp:
      perUserMonth == null ? null : Math.round(perUserMonth * clp * 10) / 10,
    costo_por_solicitud_usd: modelCalls
      ? Math.round((cost / modelCalls) * 1e6) / 1e6
      : null,
    meta_usuario_mes_clp: Number(env.AI_USER_BUDGET_CLP_MONTH) || 300,
    dolar_referencial_clp: clp,
    precios_usd_por_millon: {
      entrada: price.input,
      salida: price.output,
      fuente: price.fuente,
    },
  };
}

/** `since` (fase E1, BD-13): el presupuesto lee solo desde el inicio del mes y el límite diario desde el día, con el
 * índice ai_usage(at); sin `since` se lee todo (resumen de métricas). */
export async function readMetrics(since?: string): Promise<MetricLine[]> {
  if (process.env.DATABASE_URL) {
    const { db } = await import("./db");
    // Función con permisos acotados: devuelve solo las métricas (sin contenido), de todos los usuarios.
    const r = await db().query("select line from app.usage_lines($1)", [since ?? new Date(0).toISOString()]);
    return r.rows.map((x) => x.line as MetricLine);
  }
  return readLines<MetricLine>(FILE);
}

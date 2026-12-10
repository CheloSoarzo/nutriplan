// Límite de presupuesto de IA en el backend (pago por consumo). Dos topes por mes calendario:
// - del proyecto completo (presupuesto de pruebas, USD 5 por defecto);
// - por persona (meta de Chelo: menos de $300 CLP al mes por usuario promedio).
// Al llegar a un tope, el asistente responde con el motor (sin IA) y lo dice. Nunca se llama al modelo
// pasado el tope: el corte no depende del tope de Google, que es experimental y llega con atraso.
// El gasto se reconstruye desde metrics.jsonl al iniciar, así sobrevive reinicios.
import { costUsd, usdToClp } from "@/ai/pricing";
import { readMetrics, userHash } from "./metrics";

type Env = Record<string, string | undefined>;
const month = (now: number) => new Date(now).toISOString().slice(0, 7);

let state: {
  month: string;
  total: number;
  byUser: Map<string, number>;
} | null = null;

export function budgetConfig(env: Env = process.env) {
  const clp = Number(env.AI_USER_BUDGET_CLP_MONTH) || 300;
  return {
    /** Tope del proyecto en USD por mes. */
    projectUsd: Number(env.AI_BUDGET_USD_MONTH) || 5,
    /** Tope por persona en USD por mes (por defecto, $300 CLP al dólar referencial). */
    userUsd: Number(env.AI_USER_BUDGET_USD_MONTH) || clp / usdToClp(env),
    /** Margen para no pasarse con la última llamada (una respuesta cuesta menos de USD 0,001). */
    marginUsd: Number(env.AI_BUDGET_MARGIN_USD) || 0.01,
  };
}

async function load(now: number, env: Env) {
  const m = month(now);
  if (state?.month === m) return state;
  const byUser = new Map<string, number>();
  let total = 0;
  for (const l of await readMetrics()) {
    if (!l.at.startsWith(m)) continue;
    const c =
      l.costUsd ?? costUsd(l.model, l.promptTokens, l.completionTokens, env);
    total += c;
    byUser.set(l.user, (byUser.get(l.user) ?? 0) + c);
  }
  state = { month: m, total, byUser };
  return state;
}

export type BudgetCheck =
  | { ok: true }
  | { ok: false; scope: "proyecto" | "usuario" };

export async function checkBudget(
  userId: string,
  now = Date.now(),
  env: Env = process.env,
): Promise<BudgetCheck> {
  const s = await load(now, env);
  const c = budgetConfig(env);
  if (s.total >= c.projectUsd - c.marginUsd)
    return { ok: false, scope: "proyecto" };
  if ((s.byUser.get(userHash(userId)) ?? 0) >= c.userUsd - c.marginUsd / 10)
    return { ok: false, scope: "usuario" };
  return { ok: true };
}

export async function addSpend(
  userId: string,
  usd: number,
  now = Date.now(),
  env: Env = process.env,
) {
  const s = await load(now, env);
  const h = userHash(userId);
  s.total += usd;
  s.byUser.set(h, (s.byUser.get(h) ?? 0) + usd);
}

export async function budgetStatus(now = Date.now(), env: Env = process.env) {
  const s = await load(now, env);
  const c = budgetConfig(env);
  return {
    mes: s.month,
    gastado_usd: round(s.total),
    tope_usd: c.projectUsd,
    usado_pct: c.projectUsd ? Math.round((s.total / c.projectUsd) * 100) : 0,
    tope_usuario_usd: round(c.userUsd),
    tope_usuario_clp: Math.round(c.userUsd * usdToClp(env)),
  };
}

export function resetBudget() {
  state = null;
}

const round = (n: number) => Math.round(n * 10000) / 10000;

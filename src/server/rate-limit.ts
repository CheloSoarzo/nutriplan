// Límites de solicitudes (requisito 6). En memoria del servidor: suficiente para desarrollo y un solo proceso.
// En producción se moverán a PostgreSQL para que sobrevivan reinicios.
type Env = Record<string, string | undefined>;

const perUser = new Map<string, number[]>();
let global: { day: string; requests: number; tokens: number } = {
  day: "",
  requests: 0,
  tokens: 0,
};
const today = (now: number) => new Date(now).toISOString().slice(0, 10);

export type LimitResult =
  | { ok: true }
  | {
      ok: false;
      reason: "minuto" | "dia" | "presupuesto";
      retryAfterSec: number;
    };

export function limits(env: Env = process.env) {
  return {
    perMinute: Number(env.AI_LIMIT_PER_MINUTE) || 6,
    perDay: Number(env.AI_LIMIT_PER_DAY) || 100,
    // Tope del proyecto completo por día, bajo el límite gratis del proveedor (Groq gpt-oss-20b: 1.000 solicitudes y 200.000 tokens diarios).
    globalRequestsPerDay: Number(env.AI_BUDGET_REQUESTS_PER_DAY) || 800,
    globalTokensPerDay: Number(env.AI_BUDGET_TOKENS_PER_DAY) || 150_000,
  };
}

/** Revisa y registra una solicitud de la persona. */
export function checkUser(
  userId: string,
  now = Date.now(),
  env: Env = process.env,
): LimitResult {
  const l = limits(env);
  const list = (perUser.get(userId) ?? []).filter((t) => now - t < 86_400_000);
  const lastMinute = list.filter((t) => now - t < 60_000);
  if (lastMinute.length >= l.perMinute)
    return {
      ok: false,
      reason: "minuto",
      retryAfterSec: Math.ceil((60_000 - (now - lastMinute[0])) / 1000),
    };
  if (list.length >= l.perDay)
    return {
      ok: false,
      reason: "dia",
      retryAfterSec: Math.ceil((86_400_000 - (now - list[0])) / 1000),
    };
  list.push(now);
  perUser.set(userId, list);
  return { ok: true };
}

/** ¿Queda presupuesto del día para llamar al modelo? Si no, se responde con el respaldo del sistema. */
export function budgetLeft(now = Date.now(), env: Env = process.env): boolean {
  const l = limits(env);
  if (global.day !== today(now))
    global = { day: today(now), requests: 0, tokens: 0 };
  return (
    global.requests < l.globalRequestsPerDay &&
    global.tokens < l.globalTokensPerDay
  );
}

export function spend(calls: number, tokens: number, now = Date.now()) {
  if (global.day !== today(now))
    global = { day: today(now), requests: 0, tokens: 0 };
  global.requests += calls;
  global.tokens += tokens;
}

export function resetLimits() {
  perUser.clear();
  global = { day: "", requests: 0, tokens: 0 };
}

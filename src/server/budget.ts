// Límite de presupuesto de IA en el backend (pago por consumo). Dos topes por mes calendario:
// - del proyecto completo: tope mensual de USD 50 (decisión de Chelo, 10/12/2026), configurable;
// - por persona (meta de Chelo: menos de $300 CLP al mes por usuario promedio).
// Al llegar a un tope, el asistente responde con el motor (sin IA) y lo dice. Nunca se llama al modelo
// pasado el tope: el corte no depende del tope de Google, que es experimental y llega con atraso.
// El gasto se reconstruye desde metrics.jsonl al iniciar, así sobrevive reinicios.
import { costUsd, limitUsdToClp, usdToClp } from "@/ai/pricing";
import { readMetrics, userHash } from "./metrics";

type Env = Record<string, string | undefined>;
const month = (now: number) => new Date(now).toISOString().slice(0, 7);

let state: {
  month: string;
  total: number;
  byUser: Map<string, number>;
  loadedAt: number;
} | null = null;

/** Con base de datos, el gasto se vuelve a leer cada minuto (varios procesos o reinicios no lo pierden). */
const REFRESH_MS = 60_000;

export function budgetConfig(env: Env = process.env) {
  const clp = Number(env.AI_USER_BUDGET_CLP_MONTH) || 300;
  return {
    /** Presupuesto del proyecto en USD por mes (el mismo que se configura en Google). */
    projectUsd: Number(env.AI_BUDGET_USD_MONTH) || 50,
    /** Bloqueo interno: sobre este gasto estimado no se hacen más llamadas (USD 50 por defecto; puede ser menor que el presupuesto). */
    blockUsd: Number(env.AI_BUDGET_BLOCK_USD) || 50,
    /** Tope por persona en USD por mes (por defecto, $300 CLP al dólar referencial). */
    userUsd: Number(env.AI_USER_BUDGET_USD_MONTH) || clp / limitUsdToClp(env),
    /** Margen para no pasarse con la última llamada (una respuesta cuesta menos de USD 0,001). */
    marginUsd: Number(env.AI_BUDGET_MARGIN_USD) || 0.01,
  };
}

async function load(now: number, env: Env) {
  const m = month(now);
  if (state?.month === m && (!process.env.DATABASE_URL || now - state.loadedAt < REFRESH_MS)) return state;
  const byUser = new Map<string, number>();
  let total = 0;
  for (const l of await readMetrics(`${m}-01T00:00:00.000Z`)) {
    if (!l.at.startsWith(m)) continue;
    const c =
      l.costUsd ?? costUsd(l.model, l.promptTokens, l.completionTokens, env);
    total += c;
    byUser.set(l.user, (byUser.get(l.user) ?? 0) + c);
  }
  state = { month: m, total, byUser, loadedAt: now };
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
  if (s.total >= Math.min(c.blockUsd, c.projectUsd - c.marginUsd))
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

export const BUDGET_ALERT_LEVELS = [50, 75, 90] as const;
/** Mayor umbral alcanzado (0 si ninguno). 100 = tope alcanzado: la IA ya responde con el motor. */
export function alertLevel(spentUsd: number, projectUsd: number): 0 | 50 | 75 | 90 | 100 {
  if (!(projectUsd > 0)) return 0;
  const pct = (spentUsd / projectUsd) * 100;
  if (pct >= 100) return 100;
  return ([...BUDGET_ALERT_LEVELS].reverse().find((l) => pct >= l) ?? 0) as 0 | 50 | 75 | 90;
}

export async function budgetStatus(now = Date.now(), env: Env = process.env) {
  const s = await load(now, env);
  const c = budgetConfig(env);
  return {
    mes: s.month,
    gastado_usd: round(s.total),
    tope_usd: c.projectUsd,
    bloqueo_usd: Math.min(c.blockUsd, c.projectUsd),
    bloqueado: s.total >= Math.min(c.blockUsd, c.projectUsd - c.marginUsd),
    usado_pct: c.projectUsd ? Math.round((s.total / c.projectUsd) * 100) : 0,
    tope_usuario_usd: round(c.userUsd),
    tope_usuario_clp: Math.round(c.userUsd * limitUsdToClp(env)),
    /** Umbrales de aviso administrativo del presupuesto global (decisión 13/12: 50, 75 y 90 %). Nunca suben el tope. */
    alerta_nivel: alertLevel(s.total, c.projectUsd),
    usd_clp_referencia: usdToClp(env),
  };
}

/** Costo máximo que se reserva por respuesta (varias llamadas con herramientas). Configurable. */
export const reservationUsd = (env: Env = process.env) => Number(env.AI_RESERVATION_USD) || 0.003;

export type Reservation = { ok: true; id: string | null } | { ok: false; scope: "proyecto" | "usuario" | "grupo" };

/**
 * Revisa el presupuesto y reserva el costo máximo de la respuesta, bajo un candado de PostgreSQL: dos solicitudes
 * simultáneas no pueden pasar ambas el tope (fase B). Las reservas vencen a los 2 minutos por si el proceso se
 * reinicia a mitad de una llamada. Sin base de datos, solo revisa (desarrollo con archivos).
 */
export async function reserveBudget(userId: string, now = Date.now(), env: Env = process.env): Promise<Reservation> {
  if (!env.DATABASE_URL) {
    const c = await checkBudget(userId, now, env);
    return c.ok ? { ok: true, id: null } : c;
  }
  const s = await load(now, env);
  const cfg = budgetConfig(env);
  const h = userHash(userId);
  const r = reservationUsd(env);
  const { db } = await import("./db");
  const c = await db().connect();
  try {
    await c.query("begin");
    await c.query("select pg_advisory_xact_lock(hashtext('e4f_ai_budget'))");
    await c.query("delete from app.ai_reservation where expires_at < now()");
    const q = await c.query<{ total: string | null; mine: string | null }>(
      "select sum(usd) as total, sum(usd) filter (where user_hash = $1) as mine from app.ai_reservation",
      [h],
    );
    const held = Number(q.rows[0]?.total ?? 0);
    const mine = Number(q.rows[0]?.mine ?? 0);
    if (s.total + held + r > Math.min(cfg.blockUsd, cfg.projectUsd - cfg.marginUsd)) {
      await c.query("rollback");
      return { ok: false, scope: "proyecto" };
    }
    if ((s.byUser.get(h) ?? 0) + mine + r > cfg.userUsd - cfg.marginUsd / 10) {
      await c.query("rollback");
      return { ok: false, scope: "usuario" };
    }
    // Fase C4: tope por grupo (configuración comercial versionada). Nunca sube el tope del proyecto ni el personal.
    const group = await c.query<{ user_id: string; tier: string }>(
      `select m.user_id, h.tier from app.household_member m join app.household h on h.id = m.household_id
        where m.status = 'activo' and m.household_id = (select household_id from app.household_member where user_id = $1 and status = 'activo')`,
      [userId],
    );
    if (group.rows.length > 1) {
      const { commercialConfig } = await import("./commercial");
      const cfgC = await commercialConfig();
      const tier = cfgC.config.tiers[group.rows[0].tier as "duo"] ?? cfgC.config.tiers.familia;
      const capUsd = tier.aiClpPerGroupMonth / limitUsdToClp(env);
      const hashes = group.rows.map((r) => userHash(r.user_id));
      const spent = hashes.reduce((a, x) => a + (s.byUser.get(x) ?? 0), 0);
      const heldG = Number((await c.query<{ t: string | null }>("select sum(usd) as t from app.ai_reservation where user_hash = any($1)", [hashes])).rows[0]?.t ?? 0);
      if (spent + heldG + r > capUsd) {
        await c.query("rollback");
        return { ok: false, scope: "grupo" };
      }
    }
    const ins = await c.query<{ id: string }>(
      "insert into app.ai_reservation (user_hash, usd, expires_at) values ($1, $2, now() + interval '2 minutes') returning id",
      [h, r],
    );
    await c.query("commit");
    return { ok: true, id: ins.rows[0].id };
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

/** Libera la reserva una vez registrado el gasto real (en app.ai_usage). */
export async function releaseBudget(id: string | null) {
  if (!id || !process.env.DATABASE_URL) return;
  const { db } = await import("./db");
  await db().query("delete from app.ai_reservation where id = $1", [id]).catch(() => {});
}

export function resetBudget() {
  state = null;
}

const round = (n: number) => Math.round(n * 10000) / 10000;

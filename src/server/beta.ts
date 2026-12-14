// Beta privada (1.0.0-rc.1, A6): acceso solo por invitación, máximo inicial de 20 adultos, prueba que cuenta desde
// la activación individual (la creación de la cuenta), extensión manual y evaluación al final.
// Con ACCESS_INVITE_ONLY=1 solo pueden crear cuenta los correos invitados (o de administración); quien ya tiene
// cuenta sigue pudiendo entrar. El panel muestra uso y comentarios, nunca datos de salud.
import { db } from "./db";
import { isAdmin } from "./auth";
import { userHash } from "./metrics";
import { recordAdminAction, type AuditActor } from "./admin-audit";

type Env = Record<string, string | undefined>;

export const inviteOnly = (env: Env = process.env) => env.ACCESS_INVITE_ONLY === "1";

export function betaMax(env: Env = process.env) {
  const n = Number(env.ACCESS_BETA_MAX);
  return Number.isFinite(n) && n >= 1 ? Math.min(Math.floor(n), 500) : 20;
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export function normalizeEmail(raw: string): string | null {
  const e = raw.trim().toLowerCase();
  return e.length <= 254 && EMAIL.test(e) ? e : null;
}

/** ¿Puede este correo CREAR una cuenta? Administración siempre; con invitación obligatoria, solo invitados vigentes. */
export async function invitedOrAdmin(email: string, env: Env = process.env): Promise<boolean> {
  if (!inviteOnly(env)) return true;
  const e = normalizeEmail(email);
  if (!e) return false;
  if (isAdmin({ id: "", email: e, name: "" }, env)) return true;
  const r = await db().query("select 1 from app.beta_invite where email = $1 and revoked_at is null", [e]);
  return r.rowCount === 1;
}

/** Enlace mágico: quien ya tiene cuenta entra siempre (aunque su invitación se haya retirado; la cuenta se pausa aparte). */
export async function mayRequestLink(email: string, env: Env = process.env): Promise<boolean> {
  if (!inviteOnly(env)) return true;
  const e = normalizeEmail(email);
  if (!e) return false;
  const u = await db().query('select 1 from "user" where lower(email) = $1', [e]);
  return u.rowCount === 1 || invitedOrAdmin(e, env);
}

/** Marca la invitación como activada por la cuenta recién creada (desde aquí corren los días de prueba). */
export async function activateInvite(userId: string, email: string) {
  const e = normalizeEmail(email);
  if (!e) return;
  await db().query(
    "update app.beta_invite set user_id = $2, activated_at = now() where email = $1 and user_id is null and revoked_at is null",
    [e, userId],
  );
}

export type InviteResult = { ok: true } | { ok: false; reason: "correo_invalido" | "cupo_completo" | "ya_invitado" };

/** Invita un correo. El cupo (invitaciones vigentes) se controla dentro de una transacción con bloqueo. */
export async function inviteBeta(raw: string, actor: AuditActor, env: Env = process.env): Promise<InviteResult> {
  const email = normalizeEmail(raw);
  if (!email) {
    await recordAdminAction({ actor, action: "invitar_beta", target: null, result: "rechazado", detail: { motivo: "correo_invalido" } });
    return { ok: false, reason: "correo_invalido" };
  }
  const c = await db().connect();
  try {
    await c.query("begin");
    await c.query("select pg_advisory_xact_lock(hashtext('e4f:beta_invite'))");
    const cur = await c.query<{ revoked_at: Date | null }>("select revoked_at from app.beta_invite where email = $1", [email]);
    if (cur.rows[0] && !cur.rows[0].revoked_at) {
      await c.query("rollback");
      return { ok: false, reason: "ya_invitado" };
    }
    const n = await c.query<{ n: string }>("select count(*) as n from app.beta_invite where revoked_at is null");
    if (Number(n.rows[0].n) >= betaMax(env)) {
      await c.query("rollback");
      await recordAdminAction({ actor, action: "invitar_beta", target: null, result: "rechazado", detail: { motivo: "cupo_completo", cupo: betaMax(env) } });
      return { ok: false, reason: "cupo_completo" };
    }
    if (cur.rows[0])
      await c.query("update app.beta_invite set revoked_at = null, invited_at = now(), invited_by = $2 where email = $1", [email, actor.label]);
    else await c.query("insert into app.beta_invite (email, invited_by) values ($1, $2)", [email, actor.label]);
    // El registro de auditoría no guarda el correo invitado: solo que hubo una invitación y el cupo usado.
    await recordAdminAction({ actor, action: "invitar_beta", target: null, result: "ok", detail: { vigentes: Number(n.rows[0].n) + 1, cupo: betaMax(env) } }, c);
    await c.query("commit");
    return { ok: true };
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

/** Retira una invitación: ya no permite crear cuenta. Si ya la activó, la cuenta se pausa aparte desde el panel. */
export async function revokeInvite(raw: string, actor: AuditActor) {
  const email = normalizeEmail(raw);
  if (!email) return false;
  const r = await db().query<{ user_id: string | null }>(
    "update app.beta_invite set revoked_at = now() where email = $1 and revoked_at is null returning user_id",
    [email],
  );
  await recordAdminAction({ actor, action: "revocar_invitacion", target: r.rows[0]?.user_id ?? null, result: r.rowCount ? "ok" : "rechazado" });
  return (r.rowCount ?? 0) > 0;
}

export type FeedbackKind = "evaluacion" | "error" | "sugerencia";

export async function recordFeedback(userId: string, input: { kind: FeedbackKind; rating?: number | null; body?: string | null }) {
  const body = (input.body ?? "").trim().slice(0, 2000) || null;
  const rating = input.kind === "evaluacion" && Number.isInteger(input.rating) && input.rating! >= 1 && input.rating! <= 5 ? input.rating! : null;
  if (input.kind === "evaluacion" ? rating == null : body == null) return false;
  // Límite simple contra abuso: 20 comentarios por cuenta en 24 horas.
  const recent = await db().query<{ n: string }>("select count(*) as n from app.beta_feedback where user_id = $1 and at > now() - interval '1 day'", [userId]);
  if (Number(recent.rows[0].n) >= 20) return false;
  await db().query("insert into app.beta_feedback (user_id, kind, rating, body) values ($1, $2, $3, $4)", [userId, input.kind, rating, body]);
  return true;
}

export async function hasEvaluation(userId: string) {
  const r = await db().query("select 1 from app.beta_feedback where user_id = $1 and kind = 'evaluacion' limit 1", [userId]);
  return (r.rowCount ?? 0) > 0;
}

export type BetaParticipant = {
  email: string;
  invitedAt: string;
  revoked: boolean;
  userId: string | null;
  name: string | null;
  activatedAt: string | null;
  trialEndsAt: string | null;
  status: string | null;
  lastSeen: string | null;
  activeDays7: number;
  aiCalls: number;
  aiUsd: number;
  feedback: number;
};

export type BetaSummary = {
  invited: number;
  cupo: number;
  registered: number;
  active7: number;
  avgActiveDays7: number;
  aiCalls: number;
  aiUsd: number;
  features: { kind: string; n: number }[];
  errors: number;
  suggestions: number;
  evaluations: number;
  avgRating: number | null;
};

const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);

/**
 * Indicadores del panel de la beta. Solo datos de administración y de uso: invitación, registro, última actividad,
 * días con actividad, consumo de IA (llamadas y costo), funciones usadas (eventos de producto) y comentarios.
 * Nada de perfil, peso, diario, conversaciones ni respuestas de salud.
 */
export async function betaOverview(env: Env = process.env): Promise<{ summary: BetaSummary; participants: BetaParticipant[] }> {
  const pool = db();
  const inv = await pool.query<{
    email: string; invited_at: Date; revoked_at: Date | null; user_id: string | null; activated_at: Date | null;
    name: string | null; trial_ends_at: Date | null; status: string | null; last_seen: Date | null;
  }>(
    `select i.email, i.invited_at, i.revoked_at, i.user_id, i.activated_at, u.name, a.trial_ends_at, a.status,
            (select max(s."updatedAt") from "session" s where s."userId" = i.user_id) as last_seen
       from app.beta_invite i
       left join "user" u on u.id = i.user_id
       left join app.account_access a on a.user_id = i.user_id
      order by i.revoked_at nulls first, i.invited_at desc
      limit 500`,
  );
  const ids = inv.rows.map((r) => r.user_id).filter((x): x is string => !!x);
  const hashes = new Map(ids.map((id) => [userHash(id), id]));
  const [days, ai, feats, fb, fbAll] = await Promise.all([
    hashes.size
      ? pool.query<{ user_hash: string; n: string }>(
          `select user_hash, count(distinct (at at time zone 'America/Santiago')::date) as n from app.product_event
            where user_hash = any($1) and at > now() - interval '7 days' group by user_hash`,
          [[...hashes.keys()]],
        )
      : Promise.resolve({ rows: [] as { user_hash: string; n: string }[] }),
    ids.length
      ? pool.query<{ user_id: string; n: string; usd: string | null }>(
          `select user_id, count(*) as n, sum(coalesce((line->>'costUsd')::numeric, 0)) as usd from app.ai_usage
            where user_id = any($1) and at > now() - interval '30 days' group by user_id`,
          [ids],
        )
      : Promise.resolve({ rows: [] as { user_id: string; n: string; usd: string | null }[] }),
    hashes.size
      ? pool.query<{ kind: string; n: string }>(
          `select kind, count(*) as n from app.product_event
            where user_hash = any($1) and at > now() - interval '30 days' and kind <> 'dia_activo'
            group by kind order by count(*) desc limit 12`,
          [[...hashes.keys()]],
        )
      : Promise.resolve({ rows: [] as { kind: string; n: string }[] }),
    ids.length
      ? pool.query<{ user_id: string; n: string }>("select user_id, count(*) as n from app.beta_feedback where user_id = any($1) group by user_id", [ids])
      : Promise.resolve({ rows: [] as { user_id: string; n: string }[] }),
    pool.query<{ kind: string; n: string; avg: string | null }>("select kind, count(*) as n, avg(rating) as avg from app.beta_feedback group by kind"),
  ]);
  const dayMap = new Map(days.rows.map((d) => [hashes.get(d.user_hash)!, Number(d.n)]));
  const aiMap = new Map(ai.rows.map((a) => [a.user_id, a]));
  const fbMap = new Map(fb.rows.map((f) => [f.user_id, Number(f.n)]));
  const since7 = Date.now() - 7 * 86_400_000;
  const participants: BetaParticipant[] = inv.rows.map((r) => ({
    email: r.email,
    invitedAt: r.invited_at.toISOString(),
    revoked: !!r.revoked_at,
    userId: r.user_id,
    name: r.name,
    activatedAt: iso(r.activated_at),
    trialEndsAt: iso(r.trial_ends_at),
    status: r.status,
    lastSeen: iso(r.last_seen),
    activeDays7: r.user_id ? (dayMap.get(r.user_id) ?? 0) : 0,
    aiCalls: r.user_id ? Number(aiMap.get(r.user_id)?.n ?? 0) : 0,
    aiUsd: r.user_id ? Number(aiMap.get(r.user_id)?.usd ?? 0) : 0,
    feedback: r.user_id ? (fbMap.get(r.user_id) ?? 0) : 0,
  }));
  const registered = participants.filter((p) => p.userId);
  const k = (kind: string) => fbAll.rows.find((x) => x.kind === kind);
  const summary: BetaSummary = {
    invited: participants.filter((p) => !p.revoked).length,
    cupo: betaMax(env),
    registered: registered.length,
    active7: registered.filter((p) => (p.lastSeen && Date.parse(p.lastSeen) > since7) || p.activeDays7 > 0).length,
    avgActiveDays7: registered.length ? Math.round((registered.reduce((s, p) => s + p.activeDays7, 0) / registered.length) * 10) / 10 : 0,
    aiCalls: registered.reduce((s, p) => s + p.aiCalls, 0),
    aiUsd: Math.round(registered.reduce((s, p) => s + p.aiUsd, 0) * 10000) / 10000,
    features: feats.rows.map((f) => ({ kind: f.kind, n: Number(f.n) })),
    errors: Number(k("error")?.n ?? 0),
    suggestions: Number(k("sugerencia")?.n ?? 0),
    evaluations: Number(k("evaluacion")?.n ?? 0),
    avgRating: k("evaluacion")?.avg != null ? Math.round(Number(k("evaluacion")!.avg) * 10) / 10 : null,
  };
  return { summary, participants };
}

export type FeedbackRow = { at: string; kind: FeedbackKind; rating: number | null; body: string | null; name: string | null };

export async function recentFeedback(limit = 50): Promise<FeedbackRow[]> {
  const r = await db().query<{ at: Date; kind: FeedbackKind; rating: number | null; body: string | null; name: string | null }>(
    `select f.at, f.kind, f.rating, f.body, u.name from app.beta_feedback f left join "user" u on u.id = f.user_id
      order by f.at desc, f.id desc limit $1`,
    [Math.min(Math.max(1, Math.floor(limit)), 200)],
  );
  return r.rows.map((x) => ({ at: x.at.toISOString(), kind: x.kind, rating: x.rating, body: x.body, name: x.name }));
}

export type AppOverview = {
  registros: { d1: number; d7: number; d30: number; total: number };
  activos: { d1: number; d7: number; d30: number };
  pruebas: { vigentes: number; vencidas: number; sinPrueba: number; activas: number; pausadas: number };
  ia: { mesLlamadas: number; mesUsd: number; totalUsd: number; topeUsd: number; errores7: number; respaldos7: number; fueraPresupuesto7: number };
  errores: { reportados7: number; pantallas7: number };
  abuso: { outcome: string; n: number }[];
  funciones: { kind: string; n: number }[];
};

/**
 * Resumen de toda la app para el panel (apertura pública). Solo conteos y totales: nada por persona salvo lo que ya
 * muestra la lista de cuentas; ningún dato de perfil, salud, diario ni conversaciones.
 */
export async function appOverview(env: Env = process.env): Promise<AppOverview> {
  const pool = db();
  const month = "date_trunc('month', now() at time zone 'America/Santiago') at time zone 'America/Santiago'";
  const [reg, act, acc, ia, fb, abuse, feats] = await Promise.all([
    pool.query<{ d1: string; d7: string; d30: string; total: string }>(
      `select count(*) filter (where "createdAt" > now() - interval '1 day') as d1,
              count(*) filter (where "createdAt" > now() - interval '7 days') as d7,
              count(*) filter (where "createdAt" > now() - interval '30 days') as d30,
              count(*) as total from "user"`,
    ),
    pool.query<{ d1: string; d7: string; d30: string }>(
      `select count(distinct user_hash) filter (where at > now() - interval '1 day') as d1,
              count(distinct user_hash) filter (where at > now() - interval '7 days') as d7,
              count(distinct user_hash) as d30
         from app.product_event where kind = 'dia_activo' and at > now() - interval '30 days'`,
    ),
    pool.query<{ vigentes: string; vencidas: string; sin_prueba: string; activas: string; pausadas: string }>(
      `select count(*) filter (where status = 'trial' and trial_ends_at > now()) as vigentes,
              count(*) filter (where status = 'trial' and (trial_ends_at is null or trial_ends_at <= now()) and coalesce(note, '') not like 'Prueba gratis ya usada%') as vencidas,
              count(*) filter (where status = 'trial' and coalesce(note, '') like 'Prueba gratis ya usada%' and (trial_ends_at is null or trial_ends_at <= now())) as sin_prueba,
              count(*) filter (where status = 'active') as activas,
              count(*) filter (where status = 'suspended') as pausadas
         from app.account_access`,
    ),
    pool.query<{ mes_n: string; mes_usd: string | null; total_usd: string | null; err7: string; fb7: string; over7: string }>(
      `select count(*) filter (where at >= ${month}) as mes_n,
              sum(coalesce((line->>'costUsd')::numeric, 0)) filter (where at >= ${month}) as mes_usd,
              sum(coalesce((line->>'costUsd')::numeric, 0)) as total_usd,
              count(*) filter (where at > now() - interval '7 days' and line ? 'error') as err7,
              count(*) filter (where at > now() - interval '7 days' and line ? 'fallback') as fb7,
              count(*) filter (where at > now() - interval '7 days' and line ? 'overBudget') as over7
         from app.ai_usage`,
    ),
    pool.query<{ n: string; app: string }>(
      `select (select count(*) from app.beta_feedback where kind = 'error' and at > now() - interval '7 days') as n,
              (select count(*) from app.product_event where kind = 'error_app' and at > now() - interval '7 days') as app`,
    ),
    pool.query<{ outcome: string; n: string }>(
      `select outcome, count(*) as n from app.signup_attempt
        where at > now() - interval '7 days' and outcome not in ('enlace', 'creada') group by outcome order by count(*) desc`,
    ),
    pool.query<{ kind: string; n: string }>(
      `select kind, count(*) as n from app.product_event where at > now() - interval '30 days' and kind not in ('dia_activo', 'error_app')
        group by kind order by count(*) desc limit 15`,
    ),
  ]);
  const r = reg.rows[0], a = act.rows[0], c = acc.rows[0], i = ia.rows[0];
  const n = (x: string | null | undefined) => Number(x ?? 0);
  const tope = Number(env.AI_BUDGET_USD_MONTH);
  return {
    registros: { d1: n(r.d1), d7: n(r.d7), d30: n(r.d30), total: n(r.total) },
    activos: { d1: n(a.d1), d7: n(a.d7), d30: n(a.d30) },
    pruebas: { vigentes: n(c.vigentes), vencidas: n(c.vencidas), sinPrueba: n(c.sin_prueba), activas: n(c.activas), pausadas: n(c.pausadas) },
    ia: {
      mesLlamadas: n(i.mes_n),
      mesUsd: Math.round(n(i.mes_usd) * 10000) / 10000,
      totalUsd: Math.round(n(i.total_usd) * 10000) / 10000,
      topeUsd: Number.isFinite(tope) && tope > 0 ? tope : 50,
      errores7: n(i.err7),
      respaldos7: n(i.fb7),
      fueraPresupuesto7: n(i.over7),
    },
    errores: { reportados7: n(fb.rows[0]?.n), pantallas7: n(fb.rows[0]?.app) },
    abuso: abuse.rows.map((x) => ({ outcome: x.outcome, n: n(x.n) })),
    funciones: feats.rows.map((x) => ({ kind: x.kind, n: n(x.n) })),
  };
}

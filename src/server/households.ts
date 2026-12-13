// Grupos «Comamos juntos» (fase C4.1): crear, invitar, aceptar, permisos, consentimiento, salir, transferir y
// eliminar. Todo corre como la persona (asUser + RLS). La estructura se cambia con funciones SECURITY DEFINER de la
// migración 019, que validan quién llama y toman un candado sobre el grupo (capacidad y aceptaciones simultáneas).
// Lo que nunca sale de aquí hacia otra persona: perfil, objetivos, peso, diario, entrenamientos, correo.
import { createHmac, randomBytes, randomInt } from "node:crypto";
import type { PoolClient } from "pg";
import { ageOn, computeTargets, profileProblem, safetyFor } from "@/core/targets";
import { sanitizeLifestyle } from "@/core/lifestyle";
import { groupState, type CommercialConfig, type GroupState, type Tier } from "@/core/commercial";
import type { DayType, Macros } from "@/core/nutrition";
import { MEAL_PRESETS, type Moment } from "@/core/planner";
import { asUser, db } from "./db";
import { loadPlanContext } from "./meals";
import { PlanError } from "./plans";
import { commercialConfig } from "./commercial";
import { sendHouseholdInviteMail } from "./mail";
import { recordEvent } from "./events";

export const HOUSEHOLD_CONSENT_VERSION = "grupo-2026-12";

// ---------- Perfil de planificación (mínimo, solo para el servidor) ----------

export type PlanningProfile = {
  /** false: la persona no recibe porciones automáticas (perfil incompleto o requiere evaluación profesional). */
  plannable: boolean;
  reason?: "perfil" | "salud";
  adult: boolean;
  targets?: Record<DayType, Macros>;
  /** Alimentos que no puede comer (sin motivo: el motivo no sale de su cuenta). */
  blocked: string[];
  /** Elaborados con información incompleta para su alergia: tampoco se recomiendan en grupo. */
  warnings: string[];
  /** Gustos (suave). */
  avoided: string[];
  liked: string[];
  /** Términos de alergia no reconocidos: el grupo no puede asegurar exclusión → se advierte sin decir de quién. */
  unrecognized: boolean;
  equipment: string[];
  cookMinutes: number | null;
  /** Solo si la persona autorizó compartir entrenamientos para planificar. */
  trainings: { date: string; sport: string; durationMin: number; time?: string }[];
  /** Sus momentos de comida (para repartir la energía del día como en su minuta). */
  slots: Moment[];
  updatedAt: string;
};

/** Arma el perfil de planificación de la persona que llama (lee SUS datos con RLS). */
export async function buildPlanningProfile(c: PoolClient, today: string, shareTrainings: boolean): Promise<PlanningProfile> {
  const ctx = await loadPlanContext(c, today);
  const base = {
    blocked: Object.keys(ctx.rules.blocked),
    warnings: Object.keys(ctx.rules.warnings),
    avoided: Object.keys(ctx.rules.avoided),
    liked: Object.keys(ctx.rules.liked),
    unrecognized: ctx.rules.unrecognized.length > 0,
    updatedAt: new Date().toISOString(),
  };
  const lifestyle = sanitizeLifestyle(ctx.state.lifestyle);
  const meals = String(lifestyle.meals ?? ctx.body?.mealsPerDay ?? "4");
  const slots = MEAL_PRESETS[meals] ?? (Number(meals) >= 5 ? MEAL_PRESETS["5"] : Number(meals) <= 3 ? MEAL_PRESETS["3"] : MEAL_PRESETS["4"]);
  const shared = { slots };
  const cook = (lifestyle as { cookTime?: string }).cookTime;
  const cookMinutes = cook === "nada" ? 0 : cook === "15" ? 15 : cook === "30" ? 30 : cook === "60" ? 60 : null;
  if (!ctx.body || profileProblem(ctx.body, today))
    return { plannable: false, reason: "perfil", adult: false, ...base, ...shared, equipment: lifestyle.equipment ?? [], cookMinutes, trainings: [] };
  const adult = ageOn(ctx.body.birthDate, today) >= 18;
  if (safetyFor(ctx.body).planBlocked)
    return { plannable: false, reason: "salud", adult, ...base, ...shared, equipment: lifestyle.equipment ?? [], cookMinutes, trainings: [] };
  return {
    plannable: true,
    adult,
    targets: computeTargets(ctx.body, today),
    ...base,
    ...shared,
    equipment: lifestyle.equipment ?? [],
    cookMinutes,
    trainings: shareTrainings
      ? ctx.trainings.filter((t) => t.date >= today).map((t) => ({ date: t.date, sport: t.sport, durationMin: t.durationMin, ...(t.time ? { time: t.time } : {}) }))
      : [],
  };
}

async function myAge(c: PoolClient, today: string): Promise<{ ok: true } | { ok: false; reason: string }> {
  const ctx = await loadPlanContext(c, today);
  if (!ctx.body || profileProblem(ctx.body, today)) return { ok: false, reason: "Completa tu perfil antes de unirte a un grupo." };
  if (ageOn(ctx.body.birthDate, today) < 18) return { ok: false, reason: "Por ahora los grupos son solo para personas adultas con cuenta propia." };
  return { ok: true };
}

/** Publica (o borra) el perfil de planificación propio según su consentimiento vigente. */
export async function syncMyProfile(c: PoolClient, userId: string, today: string) {
  const m = await c.query<{ consent_at: Date | null; share_trainings: boolean }>(
    "select consent_at, share_trainings from app.household_member where user_id = $1 and status = 'activo'",
    [userId],
  );
  const row = m.rows[0];
  if (!row || !row.consent_at) {
    await c.query("delete from app.household_planning_profile where user_id = $1", [userId]);
    return null;
  }
  const profile = await buildPlanningProfile(c, today, row.share_trainings);
  await c.query(
    `insert into app.household_planning_profile (user_id, profile, updated_at) values ($1, $2, now())
     on conflict (user_id) do update set profile = excluded.profile, updated_at = now()`,
    [userId, JSON.stringify(profile)],
  );
  return profile;
}

// ---------- Tokens y códigos (solo hash en la base; nunca en logs) ----------

const SECRET = () => process.env.BETTER_AUTH_SECRET || process.env.AUTH_SECRET || "eat4fun-desarrollo";
export const hashSecret = (raw: string) => createHmac("sha256", SECRET()).update(`e4f-invite:${raw}`).digest("hex");
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function newInviteCode(): string {
  let s = "";
  for (let i = 0; i < 10; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return `${s.slice(0, 5)}-${s.slice(5)}`;
}
export const normalizeCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const newInviteToken = () => randomBytes(32).toString("base64url");
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

/**
 * Protección contra fuerza bruta de códigos (fase D: persistente en PostgreSQL, sirve con varios procesos y tras
 * reiniciar). Máximo 8 intentos por persona en 15 minutos. Se registra solo la hora, nunca el código probado.
 * Corre como la persona (RLS): solo ve e inserta sus propios intentos y no puede borrarlos.
 */
export const INVITE_ATTEMPTS = { max: 8, windowMs: 15 * 60_000 };
export async function allowInviteAttempt(userId: string, max = INVITE_ATTEMPTS.max, windowMs = INVITE_ATTEMPTS.windowMs): Promise<boolean> {
  return asUser(userId, async (c) => {
    // Serializa los intentos simultáneos de la misma persona (sin esto, N pedidos paralelos pasarían todos).
    await c.query("select pg_advisory_xact_lock(hashtext('invite_attempt:' || $1))", [userId]);
    const r = await c.query<{ n: number }>(
      "select count(*)::int as n from app.invite_attempt where user_id = $1 and at > now() - make_interval(secs => $2)",
      [userId, windowMs / 1000],
    );
    if (r.rows[0].n >= max) return false;
    await c.query("insert into app.invite_attempt (user_id) values ($1)", [userId]);
    return true;
  });
}
/** Solo pruebas: limpia intentos con el rol del servidor (no como la persona). */
export async function resetInviteAttempts(userIds?: string[]) {
  if (userIds) await db().query("delete from app.invite_attempt where user_id = any($1)", [userIds]);
  else await db().query("delete from app.invite_attempt");
}
/** Mantenimiento: los intentos de más de un día ya no sirven para el límite. */
export async function pruneInviteAttempts() {
  await db().query("delete from app.invite_attempt where at < now() - interval '1 day'");
}

function secretFrom(v: unknown): { token: string | null; code: string | null } | null {
  const x = (v && typeof v === "object" ? v : {}) as { token?: unknown; code?: unknown };
  if (typeof x.token === "string" && TOKEN_RE.test(x.token)) return { token: hashSecret(x.token), code: null };
  if (typeof x.code === "string") {
    const n = normalizeCode(x.code);
    if (n.length === 10 && [...n].every((ch) => CODE_ALPHABET.includes(ch))) return { token: null, code: hashSecret(`code:${n}`) };
  }
  return null;
}

// ---------- Lectura ----------

export type MemberView = {
  userId: string;
  displayName: string;
  role: "propietario" | "integrante";
  me: boolean;
  consented: boolean;
  sharePortions: boolean;
  canEditShopping: boolean;
  canEditPantry: boolean;
  joinedAt: string;
};
export type HouseholdView = {
  id: string;
  name: string;
  tier: Tier;
  tierLabel: string;
  capacity: number;
  state: GroupState;
  subscriptionStatus: string;
  version: number;
  createdAt: string;
  members: MemberView[];
  me: {
    role: "propietario" | "integrante";
    displayName: string;
    consented: boolean;
    consentVersion: string | null;
    sharePortions: boolean;
    shareTrainings: boolean;
    includeIndividual: boolean;
    canEditShopping: boolean;
    canEditPantry: boolean;
    version: number;
    profileStatus: "sin_consentimiento" | "listo" | "perfil" | "salud";
  };
  invites?: { id: string; channel: string; email: string | null; expiresAt: string; state: "vigente" | "vencida" | "usada" | "revocada"; createdAt: string }[];
};

type HhRow = { id: string; name: string; tier: Tier; capacity: number; subscription_status: string; version: number; created_at: Date };
type MemberRow = {
  user_id: string;
  display_name: string;
  role: "propietario" | "integrante";
  consent_at: Date | null;
  consent_version: string | null;
  share_portions: boolean;
  share_trainings: boolean;
  include_individual: boolean;
  can_edit_shopping: boolean;
  can_edit_pantry: boolean;
  joined_at: Date;
  version: number;
};

export async function myHouseholdId(c: PoolClient): Promise<string | null> {
  const r = await c.query<{ id: string | null }>("select app.my_household() as id");
  return r.rows[0]?.id ?? null;
}

export async function viewHousehold(c: PoolClient, userId: string, cfg: CommercialConfig): Promise<HouseholdView | null> {
  const id = await myHouseholdId(c);
  if (!id) return null;
  const h = (await c.query<HhRow>("select id, name, tier, capacity, subscription_status, version, created_at from app.household where id = $1", [id])).rows[0];
  if (!h) return null;
  const members = (
    await c.query<MemberRow>(
      `select user_id, display_name, role, consent_at, consent_version, share_portions, share_trainings, include_individual,
              can_edit_shopping, can_edit_pantry, joined_at, version
         from app.household_member where household_id = $1 and status = 'activo' order by joined_at`,
      [id],
    )
  ).rows;
  const mine = members.find((m) => m.user_id === userId)!;
  const prof = (await c.query<{ profile: PlanningProfile }>("select profile from app.household_planning_profile where user_id = $1", [userId])).rows[0]?.profile;
  const view: HouseholdView = {
    id: h.id,
    name: h.name,
    tier: h.tier,
    tierLabel: cfg.tiers[h.tier]?.label ?? h.tier,
    capacity: h.capacity,
    state: groupState({ capacity: h.capacity, members: members.length, subscriptionStatus: h.subscription_status }),
    subscriptionStatus: h.subscription_status,
    version: h.version,
    createdAt: h.created_at.toISOString(),
    members: members.map((m) => ({
      userId: m.user_id,
      displayName: m.display_name,
      role: m.role,
      me: m.user_id === userId,
      consented: !!m.consent_at,
      sharePortions: m.share_portions,
      canEditShopping: m.can_edit_shopping,
      canEditPantry: m.can_edit_pantry,
      joinedAt: m.joined_at.toISOString(),
    })),
    me: {
      role: mine.role,
      displayName: mine.display_name,
      consented: !!mine.consent_at,
      consentVersion: mine.consent_version,
      sharePortions: mine.share_portions,
      shareTrainings: mine.share_trainings,
      includeIndividual: mine.include_individual,
      canEditShopping: mine.can_edit_shopping,
      canEditPantry: mine.can_edit_pantry,
      version: mine.version,
      profileStatus: !mine.consent_at ? "sin_consentimiento" : !prof ? "perfil" : prof.plannable ? "listo" : (prof.reason ?? "perfil"),
    },
  };
  if (mine.role === "propietario") {
    const inv = await c.query<{ id: string; channel: string; email: string | null; expires_at: Date; revoked_at: Date | null; accepted_at: Date | null; created_at: Date }>(
      "select id, channel, email, expires_at, revoked_at, accepted_at, created_at from app.household_invite where household_id = $1 order by created_at desc limit 20",
      [id],
    );
    view.invites = inv.rows.map((r) => ({
      id: r.id,
      channel: r.channel,
      email: r.email,
      expiresAt: r.expires_at.toISOString(),
      createdAt: r.created_at.toISOString(),
      state: r.accepted_at ? "usada" : r.revoked_at ? "revocada" : r.expires_at.getTime() <= Date.now() ? "vencida" : "vigente",
    }));
  }
  return view;
}

export async function getHousehold(userId: string, today: string) {
  const { config } = await commercialConfig();
  return asUser(userId, async (c) => {
    // Cada vez que la persona abre su grupo, su perfil de planificación se actualiza (si dio su consentimiento).
    if (await myHouseholdId(c)) await syncMyProfile(c, userId, today);
    return { household: await viewHousehold(c, userId, config), tiers: publicTiers(config) };
  });
}

export function publicTiers(cfg: CommercialConfig) {
  return (["individual", "duo", "familia"] as const).map((t) => ({
    tier: t,
    label: cfg.tiers[t].label,
    priceClpMonth: cfg.tiers[t].priceClpMonth,
    maxMembers: cfg.tiers[t].maxMembers,
    salesEnabled: cfg.salesEnabled,
  }));
}

// ---------- Validación ----------

const NAME_RE = /^[\p{L}\p{N} .,'&()-]{1,60}$/u;
function cleanName(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim().replace(/\s+/g, " ");
  if (!s || s.length > max || !NAME_RE.test(s)) return null;
  return s;
}
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;

function mustBeOk(code: string, messages: Record<string, [number, string]>) {
  if (code === "ok") return;
  const m = messages[code] ?? [409, "No se pudo completar la acción."];
  throw new PlanError(m[0], m[1], { reason: code });
}

// ---------- Escritura ----------

export async function createHousehold(userId: string, v: unknown, today: string) {
  const x = (v && typeof v === "object" ? v : {}) as { name?: unknown; displayName?: unknown; consent?: unknown; tier?: unknown };
  const name = cleanName(x.name, 60);
  const display = cleanName(x.displayName, 40);
  if (!name) throw new PlanError(422, "Escribe un nombre para el grupo (hasta 60 caracteres).");
  if (!display) throw new PlanError(422, "Escribe cómo quieres que te vean en el grupo (hasta 40 caracteres).");
  if (x.consent !== true && x.consent !== false) throw new PlanError(422, "Indica si autorizas usar tu perfil para planificar en el grupo.");
  const { version, config } = await commercialConfig();
  // Modalidad preliminar (sin cobros): Dúo por defecto o Familia si se elige.
  const tier = x.tier === "duo" || x.tier === "familia" ? x.tier : config.defaultGroupTier;
  const id = await asUser(userId, async (c) => {
    const age = await myAge(c, today);
    if (!age.ok) throw new PlanError(422, age.reason, { reason: "perfil" });
    try {
      const r = await c.query<{ id: string }>("select app.create_household($1, $2, $3, $4, $5) as id", [name, display, tier, config.tiers[tier].maxMembers, version]);
      if (x.consent === true) {
        await c.query("update app.household_member set consent_version = $3, consent_at = now() where household_id = $1 and user_id = $2", [r.rows[0].id, userId, HOUSEHOLD_CONSENT_VERSION]);
        await syncMyProfile(c, userId, today);
      }
      return r.rows[0].id;
    } catch (e) {
      if ((e as Error).message?.includes("ya_en_grupo") || (e as { code?: string }).code === "23505")
        throw new PlanError(409, "Ya perteneces a un grupo. Sal de ese grupo antes de crear otro.", { reason: "ya_en_grupo" });
      throw e;
    }
  });
  void recordEvent("grupo_creado", userId, id);
  return getHousehold(userId, today);
}

/** Cambiar la modalidad del grupo (Dúo ↔ Familia). Sin cobros: solo cambia la capacidad. */
export async function setHouseholdTier(userId: string, v: unknown, today: string) {
  const x = (v && typeof v === "object" ? v : {}) as { tier?: unknown };
  if (x.tier !== "duo" && x.tier !== "familia") throw new PlanError(422, "Elige Dúo o Familia.");
  const { version, config } = await commercialConfig();
  return asUser(userId, async (c) => {
    const hid = await myHouseholdId(c);
    if (!hid) throw new PlanError(404, "No perteneces a un grupo.");
    const r = await c.query<{ r: string }>("select app.set_household_tier($1, $2, $3, $4) as r", [hid, x.tier, config.tiers[x.tier as "duo"].maxMembers, version]);
    mustBeOk(r.rows[0].r, {
      no_propietario: [403, "Solo quien administra el grupo cambia la modalidad."],
      sobre_capacidad: [409, "El grupo tiene más personas que esa modalidad. Nadie se quita automáticamente."],
      invalida: [422, "Modalidad inválida."],
    });
    void today;
    return { household: await viewHousehold(c, userId, config) };
  });
}

export async function createInvite(userId: string, v: unknown, origin: string) {
  const x = (v && typeof v === "object" ? v : {}) as { channel?: unknown; email?: unknown };
  const channel = x.channel === "correo" || x.channel === "enlace" || x.channel === "codigo" ? x.channel : null;
  if (!channel) throw new PlanError(422, "Elige cómo invitar: correo, enlace o código.");
  let email: string | null = null;
  if (channel === "correo") {
    email = typeof x.email === "string" ? x.email.trim().toLowerCase() : "";
    if (!EMAIL_RE.test(email)) throw new PlanError(422, "Revisa el correo.");
  }
  const { config } = await commercialConfig();
  const token = newInviteToken();
  const code = channel === "codigo" ? newInviteCode() : null;
  const out = await asUser(userId, async (c) => {
    const hid = await myHouseholdId(c);
    if (!hid) throw new PlanError(404, "No perteneces a un grupo.");
    const owner = await c.query<{ ok: boolean }>("select app.is_household_owner($1) as ok", [hid]);
    if (!owner.rows[0]?.ok) throw new PlanError(403, "Solo quien administra el grupo puede invitar.");
    const h = (await c.query<{ name: string; capacity: number }>("select name, capacity from app.household where id = $1", [hid])).rows[0];
    const n = (await c.query<{ n: number }>("select count(*)::int as n from app.household_member where household_id = $1 and status = 'activo'", [hid])).rows[0].n;
    if (n >= h.capacity) throw new PlanError(409, `El grupo ya tiene ${h.capacity} integrantes, que es el máximo de su modalidad.`, { reason: "lleno" });
    const pending = (
      await c.query<{ n: number }>(
        "select count(*)::int as n from app.household_invite where household_id = $1 and accepted_at is null and revoked_at is null and expires_at > now()",
        [hid],
      )
    ).rows[0].n;
    if (pending >= config.maxPendingInvites) throw new PlanError(429, "Tienes demasiadas invitaciones pendientes. Revoca alguna antes de crear otra.");
    const me = (await c.query<{ display_name: string }>("select display_name from app.household_member where household_id = $1 and user_id = $2", [hid, userId])).rows[0];
    const r = await c.query<{ id: string; expires_at: Date }>(
      `insert into app.household_invite (household_id, created_by, channel, email, token_hash, code_hash, expires_at)
       values ($1, $2, $3, $4, $5, $6, now() + make_interval(hours => $7)) returning id, expires_at`,
      [hid, userId, channel, email, hashSecret(token), code ? hashSecret(`code:${normalizeCode(code)}`) : null, config.inviteHours],
    );
    await c.query("insert into app.household_audit (household_id, actor_id, action, detail) values ($1, $2, 'crear_invitacion', $3)", [
      hid,
      userId,
      JSON.stringify({ canal: channel }),
    ]);
    return { id: r.rows[0].id, expiresAt: r.rows[0].expires_at.toISOString(), groupName: h.name, inviter: me.display_name, hid };
  });
  const url = `${origin}/juntos/unirse#t=${token}`;
  if (channel === "correo") await sendHouseholdInviteMail(email!, url, out.groupName, out.inviter, config.inviteHours);
  void recordEvent("invitacion_creada", userId, out.hid);
  // El token y el código se muestran una sola vez a quien invita (por correo, solo se envía).
  return {
    id: out.id,
    channel,
    expiresAt: out.expiresAt,
    ...(channel === "enlace" ? { url } : {}),
    ...(channel === "codigo" ? { code } : {}),
    ...(channel === "correo" ? { sentTo: email } : {}),
  };
}

export async function revokeInvite(userId: string, inviteId: string) {
  return asUser(userId, async (c) => {
    const r = await c.query<{ household_id: string }>(
      "update app.household_invite set revoked_at = now() where id = $1 and accepted_at is null and revoked_at is null returning household_id",
      [inviteId],
    );
    if (!r.rows[0]) throw new PlanError(404, "Esa invitación no existe o ya no se puede revocar.");
    await c.query("insert into app.household_audit (household_id, actor_id, action) values ($1, $2, 'revocar_invitacion')", [r.rows[0].household_id, userId]);
    return { ok: true };
  });
}

export async function previewInvite(userId: string, v: unknown) {
  if (!(await allowInviteAttempt(userId))) throw new PlanError(429, "Demasiados intentos. Espera unos minutos.");
  const s = secretFrom(v);
  if (!s) throw new PlanError(404, "Esa invitación no existe.", { reason: "no_existe" });
  return asUser(userId, async (c) => {
    const r = await c.query<{ household_name: string; owner_name: string; capacity: number; members: number; expires_at: Date; state: string; channel: string }>(
      "select * from app.household_invite_preview($1, $2)",
      [s.token, s.code],
    );
    const row = r.rows[0];
    if (!row) throw new PlanError(404, "Esa invitación no existe.", { reason: "no_existe" });
    return {
      groupName: row.household_name,
      ownerName: row.owner_name,
      capacity: row.capacity,
      members: row.members,
      expiresAt: row.expires_at.toISOString(),
      state: row.state,
      byEmail: row.channel === "correo",
      alreadyInGroup: !!(await myHouseholdId(c)),
      consentVersion: HOUSEHOLD_CONSENT_VERSION,
    };
  });
}

const ACCEPT_ERRORS: Record<string, [number, string]> = {
  no_existe: [404, "Esa invitación no existe."],
  usada: [410, "Esa invitación ya se usó."],
  revocada: [410, "Esa invitación fue revocada."],
  vencida: [410, "Esa invitación venció. Pide una nueva."],
  correo_distinto: [403, "Esta invitación es para otro correo. Entra con la cuenta del correo invitado."],
  ya_en_grupo: [409, "Ya perteneces a un grupo. Sal de ese grupo antes de unirte a otro."],
  lleno: [409, "El grupo ya está completo."],
};

export async function acceptInvite(userId: string, v: unknown, today: string) {
  if (!(await allowInviteAttempt(userId))) throw new PlanError(429, "Demasiados intentos. Espera unos minutos.");
  const s = secretFrom(v);
  if (!s) throw new PlanError(404, "Esa invitación no existe.", { reason: "no_existe" });
  const x = v as { displayName?: unknown; consent?: unknown };
  const display = cleanName(x.displayName, 40);
  if (!display) throw new PlanError(422, "Escribe cómo quieres que te vean en el grupo.");
  if (x.consent !== true && x.consent !== false) throw new PlanError(422, "Indica si autorizas usar tu perfil para planificar en el grupo.");
  const consent = x.consent === true ? HOUSEHOLD_CONSENT_VERSION : null;
  const hid = await asUser(userId, async (c) => {
    const age = await myAge(c, today);
    if (!age.ok) throw new PlanError(422, age.reason, { reason: "perfil" });
    const r = await c.query<{ r: string }>("select app.accept_household_invite($1, $2, $3, $4) as r", [s.token, s.code, display, consent]);
    mustBeOk(r.rows[0].r, ACCEPT_ERRORS);
    const id = (await myHouseholdId(c))!;
    await syncMyProfile(c, userId, today);
    return id;
  });
  void recordEvent("invitacion_aceptada", userId, hid);
  return getHousehold(userId, today);
}

/** Cambia la privacidad propia (y el consentimiento). Revocar el consentimiento borra al instante el perfil compartido. */
export async function updateMyMembership(userId: string, v: unknown, today: string, onRevoke?: (c: PoolClient, hid: string) => Promise<void>) {
  const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const version = x.version;
  if (typeof version !== "number" || !Number.isInteger(version)) throw new PlanError(422, "Falta la versión.");
  const sets: string[] = [];
  const vals: unknown[] = [];
  const set = (col: string, val: unknown) => {
    vals.push(val);
    sets.push(`${col} = $${vals.length + 2}`);
  };
  if (x.displayName !== undefined) {
    const d = cleanName(x.displayName, 40);
    if (!d) throw new PlanError(422, "Revisa tu nombre en el grupo.");
    set("display_name", d);
  }
  for (const [k, col] of [
    ["sharePortions", "share_portions"],
    ["shareTrainings", "share_trainings"],
    ["includeIndividual", "include_individual"],
  ] as const) {
    if (x[k] === undefined) continue;
    if (typeof x[k] !== "boolean") throw new PlanError(422, "Valor inválido.");
    set(col, x[k]);
  }
  let revoking = false;
  if (x.consent !== undefined) {
    if (typeof x.consent !== "boolean") throw new PlanError(422, "Valor inválido.");
    set("consent_version", x.consent ? HOUSEHOLD_CONSENT_VERSION : null);
    set("consent_at", x.consent ? new Date() : null);
    revoking = !x.consent;
  }
  if (!sets.length) throw new PlanError(422, "No hay cambios.");
  const { config } = await commercialConfig();
  return asUser(userId, async (c) => {
    const hid = await myHouseholdId(c);
    if (!hid) throw new PlanError(404, "No perteneces a un grupo.");
    const r = await c.query(
      `update app.household_member set ${sets.join(", ")} where household_id = $1 and user_id = $2 and version = $${vals.length + 3} and status = 'activo'`,
      [hid, userId, ...vals, version],
    );
    if (!r.rowCount) throw new PlanError(409, "Tus opciones cambiaron en otro dispositivo. Recarga.");
    await syncMyProfile(c, userId, today);
    if (revoking) {
      await c.query("insert into app.household_audit (household_id, actor_id, action) values ($1, $2, 'revocar_consentimiento')", [hid, userId]);
      if (onRevoke) await onRevoke(c, hid);
    }
    return { household: await viewHousehold(c, userId, config) };
  });
}

export async function setMemberPermissions(userId: string, memberId: string, v: unknown) {
  const x = (v && typeof v === "object" ? v : {}) as { canEditShopping?: unknown; canEditPantry?: unknown };
  const sets: string[] = [];
  const vals: unknown[] = [];
  for (const [k, col] of [
    ["canEditShopping", "can_edit_shopping"],
    ["canEditPantry", "can_edit_pantry"],
  ] as const) {
    if (x[k] === undefined) continue;
    if (typeof x[k] !== "boolean") throw new PlanError(422, "Valor inválido.");
    vals.push(x[k]);
    sets.push(`${col} = $${vals.length + 2}`);
  }
  if (!sets.length) throw new PlanError(422, "No hay cambios.");
  const { config } = await commercialConfig();
  return asUser(userId, async (c) => {
    const hid = await myHouseholdId(c);
    if (!hid) throw new PlanError(404, "No perteneces a un grupo.");
    const owner = (await c.query<{ ok: boolean }>("select app.is_household_owner($1) as ok", [hid])).rows[0].ok;
    if (!owner) throw new PlanError(403, "Solo quien administra el grupo cambia permisos.");
    const r = await c.query(`update app.household_member set ${sets.join(", ")} where household_id = $1 and user_id = $2 and status = 'activo'`, [hid, memberId, ...vals]);
    if (!r.rowCount) throw new PlanError(404, "Esa persona no está en tu grupo.");
    await c.query("insert into app.household_audit (household_id, actor_id, action) values ($1, $2, 'cambiar_permisos')", [hid, userId]);
    return { household: await viewHousehold(c, userId, config) };
  });
}

const STRUCT_ERRORS: Record<string, [number, string]> = {
  no_integrante: [404, "Esa persona no está en el grupo."],
  no_propietario: [403, "Solo quien administra el grupo puede hacer esto."],
  transferir_primero: [409, "Antes de salir, entrega la administración a otra persona del grupo o elimina el grupo."],
  ya_es_propietario: [409, "Ya administras el grupo."],
  no_a_si_mismo: [409, "Para salir usa «Salir del grupo»."],
};

export async function leaveHousehold(userId: string) {
  return asUser(userId, async (c) => {
    const hid = await myHouseholdId(c);
    if (!hid) throw new PlanError(404, "No perteneces a un grupo.");
    const r = (await c.query<{ r: string }>("select app.leave_household($1) as r", [hid])).rows[0].r;
    if (r === "grupo_eliminado") return { ok: true, deleted: true };
    mustBeOk(r, STRUCT_ERRORS);
    return { ok: true, deleted: false };
  });
}

export async function transferHousehold(userId: string, newOwner: unknown) {
  if (typeof newOwner !== "string" || !newOwner || newOwner.length > 64) throw new PlanError(422, "Elige a quién entregar la administración.");
  const { config } = await commercialConfig();
  return asUser(userId, async (c) => {
    const hid = await myHouseholdId(c);
    if (!hid) throw new PlanError(404, "No perteneces a un grupo.");
    mustBeOk((await c.query<{ r: string }>("select app.transfer_household($1, $2) as r", [hid, newOwner])).rows[0].r, STRUCT_ERRORS);
    return { household: await viewHousehold(c, userId, config) };
  });
}

export async function removeMember(userId: string, memberId: string) {
  const { config } = await commercialConfig();
  return asUser(userId, async (c) => {
    const hid = await myHouseholdId(c);
    if (!hid) throw new PlanError(404, "No perteneces a un grupo.");
    mustBeOk((await c.query<{ r: string }>("select app.remove_household_member($1, $2) as r", [hid, memberId])).rows[0].r, STRUCT_ERRORS);
    return { household: await viewHousehold(c, userId, config) };
  });
}

export async function deleteHousehold(userId: string, confirmName: unknown) {
  return asUser(userId, async (c) => {
    const hid = await myHouseholdId(c);
    if (!hid) throw new PlanError(404, "No perteneces a un grupo.");
    const h = (await c.query<{ name: string }>("select name from app.household where id = $1", [hid])).rows[0];
    if (typeof confirmName !== "string" || confirmName.trim() !== h.name) throw new PlanError(422, "Escribe el nombre exacto del grupo para confirmar.");
    mustBeOk((await c.query<{ r: string }>("select app.delete_household($1) as r", [hid])).rows[0].r, STRUCT_ERRORS);
    return { ok: true };
  });
}

/** Perfiles para planificar (solo servidor). Excluye a quien no dio consentimiento. */
export async function planningProfiles(c: PoolClient, hid: string) {
  const r = await c.query<{
    user_id: string;
    display_name: string;
    role: string;
    profile: PlanningProfile | null;
    updated_at: Date | null;
    share_portions: boolean;
    share_trainings: boolean;
    include_individual: boolean;
    consented: boolean;
  }>("select * from app.household_profiles($1)", [hid]);
  return r.rows;
}

/** Para administración: cuenta de grupos (sin contenido). */
export async function householdTotals() {
  const r = await db().query<{ groups: number; members: number; pending: number }>(
    `select (select count(*)::int from app.household) as groups,
            (select count(*)::int from app.household_member where status = 'activo') as members,
            (select count(*)::int from app.household_invite where accepted_at is null and revoked_at is null and expires_at > now()) as pending`,
  );
  return r.rows[0];
}

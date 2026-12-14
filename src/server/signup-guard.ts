// Apertura pública (1.0.0-rc.2): una prueba gratis por persona y protección contra registros masivos.
// - Correo normalizado (Gmail sin puntos ni «+etiqueta»; otros dominios sin «+etiqueta») → huella HMAC con el secreto
//   del servidor. Si esa huella ya tuvo una prueba (aunque la cuenta se haya eliminado), la cuenta nueva parte sin días.
// - Límites por IP (huella, nunca la IP), por correo y globales para pedir enlaces y crear cuentas.
// - Dominios de correo desechable bloqueados.
// Todo intento rechazado queda en app.signup_attempt para el panel («intentos de abuso»).
import { createHash, createHmac } from "node:crypto";
import { db, hasDatabase } from "./db";
import { localSecret } from "./session";

type Env = Record<string, string | undefined>;
type Hdrs = Headers | null | undefined;

export type SignupOutcome =
  | "enlace"
  | "creada"
  | "limite_ip"
  | "limite_correo"
  | "limite_global"
  | "desechable"
  | "prueba_repetida"
  | "no_invitado";

const GMAIL = new Set(["gmail.com", "googlemail.com"]);

/** Correo canónico para detectar la misma persona con variantes (puntos y «+etiqueta»). */
export function canonicalEmail(raw: string): string {
  const e = raw.trim().toLowerCase();
  const at = e.lastIndexOf("@");
  if (at < 1) return e;
  let local = e.slice(0, at);
  let domain = e.slice(at + 1);
  local = local.split("+")[0];
  if (GMAIL.has(domain)) {
    local = local.replace(/\./g, "");
    domain = "gmail.com";
  }
  return `${local}@${domain}`;
}

function pepper() {
  try {
    return localSecret("BETTER_AUTH_SECRET");
  } catch {
    return "e4f-sin-secreto";
  }
}

export const emailHash = (email: string) => createHmac("sha256", pepper()).update(`e4f-trial:${canonicalEmail(email)}`).digest("hex");

export function clientIp(h: Hdrs): string | null {
  if (!h) return null;
  const v = h.get("cf-connecting-ip") || h.get("x-forwarded-for")?.split(",")[0] || h.get("x-real-ip");
  return v?.trim() || null;
}

export const ipHash = (ip: string | null) =>
  ip ? createHash("sha256").update(`e4f-ip:${pepper()}:${ip}`).digest("hex").slice(0, 24) : null;

// Lista corta de servicios de correo desechable conocidos (se amplía con DISPOSABLE_EMAIL_DOMAINS).
const DISPOSABLE = [
  "mailinator.com", "guerrillamail.com", "guerrillamail.net", "sharklasers.com", "10minutemail.com", "10minutemail.net",
  "tempmail.com", "temp-mail.org", "temp-mail.io", "yopmail.com", "yopmail.net", "trashmail.com", "getnada.com",
  "nada.email", "maildrop.cc", "dispostable.com", "throwawaymail.com", "mohmal.com", "emailondeck.com", "fakeinbox.com",
  "mintemail.com", "mailnesia.com", "tempail.com", "tempr.email", "discard.email", "spamgourmet.com", "mailcatch.com",
  "moakt.com", "mytemp.email", "burnermail.io", "inboxkitten.com", "1secmail.com", "1secmail.net", "emailfake.com",
];

export function isDisposable(email: string, env: Env = process.env): boolean {
  const domain = email.trim().toLowerCase().split("@")[1] ?? "";
  const extra = (env.DISPOSABLE_EMAIL_DOMAINS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return [...DISPOSABLE, ...extra].some((d) => domain === d || domain.endsWith(`.${d}`));
}

const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : d;
};
export function signupLimits(env: Env = process.env) {
  return {
    accountsPerIpDay: num(env.SIGNUP_MAX_PER_IP_DAY, 3),
    accountsPerDay: num(env.SIGNUP_MAX_PER_DAY, 100),
    linksPerIpHour: num(env.SIGNUP_LINKS_PER_IP_HOUR, 10),
    linksPerEmailHour: num(env.SIGNUP_LINKS_PER_EMAIL_HOUR, 5),
  };
}

export async function recordAttempt(outcome: SignupOutcome, opts: { ip?: string | null; email?: string | null } = {}) {
  if (!hasDatabase()) return;
  await db()
    .query("insert into app.signup_attempt (ip_hash, email_hash, outcome) values ($1, $2, $3)", [
      ipHash(opts.ip ?? null),
      opts.email ? emailHash(opts.email) : null,
      outcome,
    ])
    .catch(() => {});
}

async function count(sql: string, params: unknown[]) {
  const r = await db().query<{ n: string }>(sql, params);
  return Number(r.rows[0]?.n ?? 0);
}

export type GuardResult = { ok: true } | { ok: false; reason: Exclude<SignupOutcome, "enlace" | "creada" | "prueba_repetida"> };

/** Antes de enviar un enlace de acceso: límites por IP y por correo (también para cuentas existentes). */
export async function checkLinkRequest(email: string, headers: Hdrs, env: Env = process.env): Promise<GuardResult> {
  if (!hasDatabase()) return { ok: true };
  const ip = clientIp(headers);
  // Correo desechable: se rechaza ya al pedir el enlace (no se gasta un envío de correo).
  if (isDisposable(email, env)) {
    await recordAttempt("desechable", { ip, email });
    return { ok: false, reason: "desechable" };
  }
  const lim = signupLimits(env);
  const eh = emailHash(email);
  const ih = ipHash(ip);
  if (ih && (await count("select count(*) as n from app.signup_attempt where ip_hash = $1 and outcome = 'enlace' and at > now() - interval '1 hour'", [ih])) >= lim.linksPerIpHour) {
    await recordAttempt("limite_ip", { ip, email });
    return { ok: false, reason: "limite_ip" };
  }
  if ((await count("select count(*) as n from app.signup_attempt where email_hash = $1 and outcome = 'enlace' and at > now() - interval '1 hour'", [eh])) >= lim.linksPerEmailHour) {
    await recordAttempt("limite_correo", { ip, email });
    return { ok: false, reason: "limite_correo" };
  }
  await recordAttempt("enlace", { ip, email });
  return { ok: true };
}

/** Antes de crear una cuenta (Google o enlace): correo desechable, límite por IP y límite global diario. */
export async function checkNewAccount(email: string, headers: Hdrs, env: Env = process.env): Promise<GuardResult> {
  if (!hasDatabase()) return { ok: true };
  const ip = clientIp(headers);
  if (isDisposable(email, env)) {
    await recordAttempt("desechable", { ip, email });
    return { ok: false, reason: "desechable" };
  }
  const lim = signupLimits(env);
  const ih = ipHash(ip);
  if (ih && (await count("select count(*) as n from app.signup_attempt where ip_hash = $1 and outcome = 'creada' and at > now() - interval '1 day'", [ih])) >= lim.accountsPerIpDay) {
    await recordAttempt("limite_ip", { ip, email });
    return { ok: false, reason: "limite_ip" };
  }
  if ((await count("select count(*) as n from app.signup_attempt where outcome = 'creada' and at > now() - interval '1 day'", [])) >= lim.accountsPerDay) {
    await recordAttempt("limite_global", { ip, email });
    return { ok: false, reason: "limite_global" };
  }
  return { ok: true };
}

/**
 * Después de crear la cuenta: registra la creación y la prueba gratis. Si ese correo (normalizado) ya tuvo una prueba,
 * la cuenta nueva queda sin días gratis (prueba terminada al crearla). Devuelve true si le corresponde prueba.
 */
export async function claimTrial(userId: string, email: string, createdAt: Date, headers: Hdrs): Promise<boolean> {
  if (!hasDatabase()) return true;
  const ip = clientIp(headers);
  await recordAttempt("creada", { ip, email });
  const r = await db().query("insert into app.trial_ledger (email_hash) values ($1) on conflict do nothing", [emailHash(email)]);
  if (r.rowCount === 1) return true;
  await recordAttempt("prueba_repetida", { ip, email });
  await db().query(
    `insert into app.account_access (user_id, status, trial_ends_at, paid_until, note) values ($1, 'trial', $2, null, 'Prueba gratis ya usada con este correo')
     on conflict (user_id) do update set trial_ends_at = excluded.trial_ends_at, note = excluded.note where app.account_access.status = 'trial'`,
    [userId, createdAt],
  );
  return false;
}

/** Al eliminar una cuenta, su correo queda marcado como «prueba usada» (solo la huella). */
export async function rememberTrialUsed(email: string) {
  if (!hasDatabase()) return;
  await db().query("insert into app.trial_ledger (email_hash) values ($1) on conflict do nothing", [emailHash(email)]).catch(() => {});
}

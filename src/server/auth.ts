// Autenticación (Etapa B, ADR-013): Better Auth 1.7 con Google y enlace mágico por correo.
// Apple queda preparado y apagado (APPLE_ENABLED=1 + credenciales; requiere cuenta Apple Developer, USD 99/año).
import { PUBLIC_MAIL_DOMAINS, adminList } from "./admin-list";
import { betterAuth } from "better-auth";
import { magicLink } from "better-auth/plugins";
import { nextCookies } from "better-auth/next-js";
import { APIError } from "better-auth/api";
import { db } from "./db";
import { sendMagicLinkMail } from "./mail";
import { localSecret } from "./session";

type Env = Record<string, string | undefined>;

export function enabledProviders(env: Env = process.env) {
  return {
    google: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    apple:
      env.APPLE_ENABLED === "1" &&
      !!(env.APPLE_CLIENT_ID && env.APPLE_CLIENT_SECRET),
    magicLink: true,
  };
}

/** Lista de correos o dominios («@eat4fun.cl») separados por coma. */
function emailList(raw: string | undefined) {
  return (raw ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

function matches(list: string[], email: string) {
  const e = email.trim().toLowerCase();
  return list.some((x) => (x.startsWith("@") ? e.endsWith(x) : e === x));
}

/**
 * Prueba cerrada: si ALLOWED_EMAILS tiene valores, solo esos correos (y los de ADMIN_EMAILS)
 * pueden crear cuenta o pedir enlace. Vacío = registro abierto.
 */
export function signupAllowed(email: string, env: Env = process.env) {
  const allowed = emailList(env.ALLOWED_EMAILS);
  if (allowed.length === 0) return true;
  return matches([...allowed, ...emailList(env.ADMIN_EMAILS)], email);
}

export const CLOSED_MESSAGE = "ACCESO_CERRADO";
export const LIMIT_MESSAGE = "DEMASIADOS_INTENTOS";
export const DISPOSABLE_MESSAGE = "CORREO_DESECHABLE";

/** Encabezados de la solicitud que originó el hook (para la huella de IP). */
function ctxHeaders(ctx: unknown): Headers | null {
  const c = ctx as { headers?: Headers; request?: Request } | null | undefined;
  return c?.headers ?? c?.request?.headers ?? null;
}

function create() {
  const env = process.env;
  const on = enabledProviders(env);
  const baseURL = env.BETTER_AUTH_URL ?? "http://localhost:3000";
  return betterAuth({
    appName: "eat4fun",
    baseURL,
    secret: localSecret("BETTER_AUTH_SECRET"),
    database: db(),
    trustedOrigins: [
      baseURL,
      ...(env.BETTER_AUTH_TRUSTED_ORIGINS ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ],
    // Límite de intentos de Better Auth (enlace mágico: 5 por minuto). Solo las pruebas automáticas lo apagan.
    rateLimit: { enabled: env.AUTH_RATE_LIMIT !== "0" },
    // Detrás de Cloudflare y Caddy: la IP real viene en cf-connecting-ip (para el límite de intentos por IP).
    advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip", "x-forwarded-for"] } },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
    },
    socialProviders: {
      ...(on.google
        ? {
            google: {
              clientId: env.GOOGLE_CLIENT_ID!,
              clientSecret: env.GOOGLE_CLIENT_SECRET!,
              prompt: "select_account" as const,
            },
          }
        : {}),
      ...(on.apple
        ? {
            apple: {
              clientId: env.APPLE_CLIENT_ID!,
              clientSecret: env.APPLE_CLIENT_SECRET!,
            },
          }
        : {}),
    },
    // Tokens de Google (corrección fase A → B): eat4fun solo usa Google para entrar, nunca llama a sus APIs en
    // nombre de la persona. No se guardan los tokens de acceso, refresco ni identidad (los hooks de abajo los
    // vacían) y, si alguno quedara, se cifra. Los tokens que ya estén en la base no se borran solos: ver
    // docs/operacion/respaldos.md §6 (SQL opcional, con respaldo previo).
    account: { encryptOAuthTokens: true },
    // Bloquea cuentas nuevas fuera de la lista también cuando entran con Google.
    databaseHooks: {
      account: {
        create: { before: async (account) => ({ data: stripTokens(account) }) },
        update: { before: async (account) => ({ data: stripTokens(account) }) },
      },
      user: {
        create: {
          before: async (user, ctx) => {
            if (!signupAllowed(user.email, env))
              throw new APIError("FORBIDDEN", { message: CLOSED_MESSAGE });
            // Beta privada (A6): con ACCESS_INVITE_ONLY=1 solo crean cuenta los correos invitados o de administración.
            const { invitedOrAdmin } = await import("./beta");
            if (!(await invitedOrAdmin(user.email, env))) {
              const { recordAttempt } = await import("./signup-guard");
              await recordAttempt("no_invitado", { ip: null, email: user.email });
              throw new APIError("FORBIDDEN", { message: CLOSED_MESSAGE });
            }
            // Apertura pública: correos desechables, límite por IP y tope diario de cuentas nuevas.
            const { checkNewAccount } = await import("./signup-guard");
            const g = await checkNewAccount(user.email, ctxHeaders(ctx), env);
            if (!g.ok) throw new APIError("FORBIDDEN", { message: g.reason === "desechable" ? DISPOSABLE_MESSAGE : LIMIT_MESSAGE });
          },
          // Métrica comercial (fase C4): solo el evento y un identificador cifrado; nunca el correo.
          after: async (user, ctx) => {
            // Una prueba gratis por persona: si este correo ya la usó, la cuenta nueva parte sin días.
            const { claimTrial } = await import("./signup-guard");
            await claimTrial(user.id, user.email, new Date(user.createdAt ?? Date.now()), ctxHeaders(ctx)).catch(() => true);
            const { recordEvent } = await import("./events");
            void recordEvent("cuenta_creada", user.id);
            const { activateInvite } = await import("./beta");
            await activateInvite(user.id, user.email).catch(() => {});
          },
        },
      },
    },
    plugins: [
      magicLink({
        expiresIn: 60 * 10,
        storeToken: "hashed",
        sendMagicLink: async ({ email, url }, ctx) => {
          if (!signupAllowed(email, env))
            throw new APIError("FORBIDDEN", { message: CLOSED_MESSAGE });
          const { mayRequestLink } = await import("./beta");
          if (!(await mayRequestLink(email, env))) {
            const { recordAttempt } = await import("./signup-guard");
            await recordAttempt("no_invitado", { ip: null, email });
            throw new APIError("FORBIDDEN", { message: CLOSED_MESSAGE });
          }
          const { checkLinkRequest } = await import("./signup-guard");
          const g = await checkLinkRequest(email, ctxHeaders(ctx), env);
          if (!g.ok)
            throw g.reason === "desechable"
              ? new APIError("FORBIDDEN", { message: DISPOSABLE_MESSAGE })
              : new APIError("TOO_MANY_REQUESTS", { message: LIMIT_MESSAGE });
          await sendMagicLinkMail(email, url);
        },
      }),
      nextCookies(),
    ],
  });
}

/** Quita los tokens de proveedores externos antes de guardar la cuenta de acceso (no se usan). */
export function stripTokens<T extends Record<string, unknown>>(account: T): T {
  const out: Record<string, unknown> = { ...account };
  for (const k of ["accessToken", "refreshToken", "idToken"]) if (k in out) out[k] = null;
  for (const k of ["accessTokenExpiresAt", "refreshTokenExpiresAt"]) if (k in out) out[k] = null;
  return out as T;
}

type Auth = ReturnType<typeof create>;
const g = globalThis as unknown as { __e4fAuth?: Auth };

/** Instancia única (se crea al primer uso, así el build no necesita base de datos). */
export function getAuth(): Auth {
  g.__e4fAuth ??= create();
  return g.__e4fAuth;
}

export type CurrentUser = { id: string; email: string; name: string };

/** Persona de la solicitud según la sesión de Better Auth; null si no hay sesión válida. */
export async function currentUser(
  headers: Headers,
): Promise<CurrentUser | null> {
  const s = await getAuth().api.getSession({ headers });
  return s?.user
    ? { id: s.user.id, email: s.user.email, name: s.user.name }
    : null;
}

/** Administración del consumo de IA: correos o dominios propios de ADMIN_EMAILS (ver admin-list.ts). */
export { PUBLIC_MAIL_DOMAINS, adminList };

export function isAdmin(user: CurrentUser | null, env: Env = process.env) {
  if (!user) return false;
  // Acepta correos completos o dominios propios («@eat4fun.cl»), nunca dominios de correo público.
  return matches(adminList(env), user.email);
}

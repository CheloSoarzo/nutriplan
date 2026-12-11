// Autenticación (Etapa B, ADR-013): Better Auth 1.7 con Google y enlace mágico por correo.
// Apple queda preparado y apagado (APPLE_ENABLED=1 + credenciales; requiere cuenta Apple Developer, USD 99/año).
import { betterAuth } from "better-auth";
import { magicLink } from "better-auth/plugins";
import { nextCookies } from "better-auth/next-js";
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
    plugins: [
      magicLink({
        expiresIn: 60 * 10,
        storeToken: "hashed",
        sendMagicLink: ({ email, url }) => sendMagicLinkMail(email, url),
      }),
      nextCookies(),
    ],
  });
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

/** Administración del consumo de IA: correos o dominios de ADMIN_EMAILS. */
export function isAdmin(user: CurrentUser | null, env: Env = process.env) {
  if (!user) return false;
  const list = (env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const email = user.email.toLowerCase();
  // Acepta correos completos o dominios («@eat4fun.cl»).
  return list.some((x) => (x.startsWith("@") ? email.endsWith(x) : email === x));
}

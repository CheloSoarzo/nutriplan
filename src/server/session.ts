// Utilidades de sesión del servidor. Desde la Etapa B la sesión la maneja Better Auth (src/server/auth.ts);
// aquí quedan la respuesta privada y el secreto local de desarrollo.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { dataDir } from "./store";

const cache = new Map<string, string>();
/**
 * Secreto del entorno o, solo en desarrollo, uno aleatorio guardado en .data (no se versiona).
 * En producción falta = error: nunca se usa un secreto inventado.
 */
export function localSecret(envName: string): string {
  const fromEnv = process.env[envName];
  if (fromEnv) return fromEnv;
  if (process.env.NODE_ENV === "production")
    throw new Error(`Falta ${envName} en el entorno`);
  const hit = cache.get(envName);
  if (hit) return hit;
  const file = path.join(dataDir(), envName.toLowerCase());
  let value: string;
  if (existsSync(file)) value = readFileSync(file, "utf8").trim();
  else {
    mkdirSync(dataDir(), { recursive: true });
    value = randomBytes(32).toString("hex");
    writeFileSync(file, value, { mode: 0o600 });
  }
  cache.set(envName, value);
  return value;
}

/** HTTPS detrás del proxy de producción → cookie Secure. En la red local (http://192.168…) no se puede. */
export const isHttps = (request: Request) =>
  request.headers.get("x-forwarded-proto") === "https" ||
  request.url.startsWith("https:");

/** Respuesta JSON privada: nunca se guarda en cachés (requisito 9). */
export function privateJson(
  body: unknown,
  init: { status?: number; setCookie?: string; headers?: Record<string, string> } = {},
): Response {
  const headers = new Headers({
    "Content-Type": "application/json",
    "Cache-Control": "no-store, private",
    Vary: "Cookie",
    ...init.headers,
  });
  if (init.setCookie) headers.append("Set-Cookie", init.setCookie);
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers,
  });
}

export const unauthorized = () =>
  privateJson({ error: "Inicia sesión para continuar" }, { status: 401 });

/**
 * Las rutas que cambian datos rechazan solicitudes de otro sitio (SEG-19). Los navegadores mandan Origin en
 * POST/PATCH/DELETE; sin Origin (clientes de prueba del servidor) se acepta, porque la cookie es SameSite=Lax.
 */
export function foreignOrigin(request: Request): Response | null {
  const origin = request.headers.get("origin");
  if (!origin) return null;
  const allowed = new Set<string>();
  try {
    allowed.add(new URL(request.url).origin);
  } catch {}
  for (const u of [process.env.BETTER_AUTH_URL, ...(process.env.BETTER_AUTH_TRUSTED_ORIGINS ?? "").split(",")]) {
    try {
      if (u?.trim()) allowed.add(new URL(u.trim()).origin);
    } catch {}
  }
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (host) {
    allowed.add(`https://${host}`);
    allowed.add(`http://${host}`);
  }
  return allowed.has(origin) ? null : privateJson({ error: "Origen no permitido" }, { status: 403 });
}

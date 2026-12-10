// Sesión local firmada (Etapa A). Cada navegador recibe un id aleatorio en una cookie httpOnly firmada con HMAC:
// el teléfono no puede elegir ni falsificar de quién son los datos. En la Etapa B el id viene de Better Auth.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { dataDir } from "./store";

export const COOKIE = "e4f_sid";
const ID_RE = /^[a-f0-9]{32}$/;

let cached: string | null = null;
/** Secreto para firmar: SESSION_SECRET del entorno o uno aleatorio guardado en .data (no se versiona). */
function secret(): string {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (cached) return cached;
  const file = path.join(dataDir(), "session-secret");
  if (existsSync(file)) cached = readFileSync(file, "utf8").trim();
  else {
    mkdirSync(dataDir(), { recursive: true });
    cached = randomBytes(32).toString("hex");
    writeFileSync(file, cached, { mode: 0o600 });
  }
  return cached;
}

const sign = (id: string) =>
  createHmac("sha256", secret()).update(id).digest("hex");

export function verify(value: string | undefined): string | null {
  if (!value) return null;
  const [id, sig] = value.split(".");
  if (!id || !sig || !ID_RE.test(id)) return null;
  const a = Buffer.from(sig, "hex");
  const b = Buffer.from(sign(id), "hex");
  return a.length === b.length && timingSafeEqual(a, b) ? id : null;
}

function readCookie(request: Request, name: string): string | undefined {
  const raw = request.headers.get("cookie") ?? "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return undefined;
}

/** HTTPS detrás del proxy de producción → cookie Secure. En la red local (http://192.168…) no se puede. */
export const isHttps = (request: Request) =>
  request.headers.get("x-forwarded-proto") === "https" ||
  request.url.startsWith("https:");

export function cookieFor(id: string, https: boolean): string {
  const secure = https ? "; Secure" : "";
  return `${COOKIE}=${id}.${sign(id)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 180}${secure}`;
}

/** Usuario de la solicitud. Si no hay sesión válida, crea una nueva y devuelve la cookie que hay que enviar. */
export function session(request: Request): {
  userId: string;
  setCookie?: string;
} {
  const id = verify(readCookie(request, COOKIE));
  if (id) return { userId: id };
  const fresh = randomBytes(16).toString("hex");
  return { userId: fresh, setCookie: cookieFor(fresh, isHttps(request)) };
}

/** Respuesta JSON privada: nunca se guarda en cachés (requisito 9). */
export function privateJson(
  body: unknown,
  init: { status?: number; setCookie?: string } = {},
): Response {
  const headers = new Headers({
    "Content-Type": "application/json",
    "Cache-Control": "no-store, private",
    Vary: "Cookie",
  });
  if (init.setCookie) headers.append("Set-Cookie", init.setCookie);
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers,
  });
}

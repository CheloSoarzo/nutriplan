// Envío de correos. En desarrollo (MAIL_MODE=local, por defecto) no sale nada a internet: el enlace se muestra
// en la terminal y en /dev/correos. El envío real (por ejemplo, Gmail del proyecto) queda para cuando Chelo lo apruebe.
import { appendLine, readLines } from "./store";

export type DevMail = { at: string; to: string; subject: string; url: string };
const FILE = "correos-dev.jsonl";

export const mailMode = () => process.env.MAIL_MODE ?? "local";

/**
 * El correo local (sin envío real) solo se permite en desarrollo o si la app corre en una dirección privada
 * (localhost o red local). Una instalación pública nunca muestra enlaces de acceso en pantalla.
 */
export function devMailAllowed(env: Record<string, string | undefined> = process.env) {
  if (env.NODE_ENV !== "production") return true;
  try {
    const host = new URL(env.BETTER_AUTH_URL ?? "http://localhost:3000").hostname;
    return /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|[\w-]+\.local)$/.test(host);
  } catch {
    return false;
  }
}

export async function sendMagicLinkMail(to: string, url: string) {
  if (mailMode() !== "local")
    throw new Error(`MAIL_MODE=${mailMode()} todavía no está implementado`);
  if (!devMailAllowed())
    throw new Error("El correo local solo funciona en una dirección privada");
  const mail: DevMail = {
    at: new Date().toISOString(),
    to,
    subject: "Tu enlace para entrar a eat4fun",
    url,
  };
  await appendLine(FILE, mail);
  console.log(`\n[eat4fun · correo de desarrollo] Enlace para ${to}:\n${url}\n`);
}

/** Últimos correos de desarrollo (solo fuera de producción). */
export async function devMails(limit = 20): Promise<DevMail[]> {
  if (!devMailAllowed()) return [];
  return (await readLines<DevMail>(FILE)).slice(-limit).reverse();
}

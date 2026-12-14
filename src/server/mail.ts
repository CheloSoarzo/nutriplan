// Envío de correos. En desarrollo (MAIL_MODE=local, por defecto) no sale nada a internet: el enlace se muestra
// en la terminal y en /dev/correos. En producción, MAIL_MODE=brevo envía el enlace con la API de Brevo
// (BREVO_API_KEY y MAIL_FROM, por ejemplo "eat4fun <hola@eat4fun.cl>", con el dominio autenticado en Brevo).
// MAIL_MODE=resend queda como alternativa (RESEND_API_KEY).
import { appendLine, readLines } from "./store";

export type DevMail = { at: string; to: string; subject: string; url: string; kind?: "acceso" | "invitacion" };
const FILE = "correos-dev.jsonl";

export const mailMode = () => process.env.MAIL_MODE ?? "local";

/**
 * El correo local (sin envío real) solo se permite en desarrollo o si la app corre en una dirección privada
 * (localhost o red local). Una instalación pública nunca muestra enlaces de acceso en pantalla.
 */
export function devMailAllowed(env: Record<string, string | undefined> = process.env) {
  if (env.NODE_ENV !== "production") return true;
  // Producción con envío real (Brevo): nunca hay correos de desarrollo que mostrar (SEG-25).
  if ((env.MAIL_MODE ?? "local") !== "local") return false;
  try {
    const host = new URL(env.BETTER_AUTH_URL ?? "http://localhost:3000").hostname;
    return /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|[\w-]+\.local)$/.test(host);
  } catch {
    return false;
  }
}

const escapeHtml = (t: string) =>
  t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Arma el correo del enlace mágico (texto y HTML simple, sin imágenes ni rastreo). */
export function magicLinkMessage(url: string) {
  const subject = "Tu enlace para entrar a eat4fun";
  const text = `Hola:\n\nUsa este enlace para entrar a eat4fun:\n${url}\n\nVence en unos minutos y sirve una sola vez. Si no lo pediste, ignora este correo.\n\neat4fun`;
  const safe = escapeHtml(url);
  const html = `<p>Hola:</p><p><a href="${safe}">Entrar a eat4fun</a></p><p>Si el botón no funciona, copia este enlace en el navegador:<br>${safe}</p><p>Vence en unos minutos y sirve una sola vez. Si no lo pediste, ignora este correo.</p><p>eat4fun</p>`;
  return { subject, text, html };
}

/** Envía con la API de Resend. Exportada para pruebas (fetchImpl reemplazable). */
export async function sendWithResend(
  to: string,
  url: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
  message: { subject: string; text: string; html: string } = magicLinkMessage(url),
) {
  const key = env.RESEND_API_KEY;
  const from = env.MAIL_FROM;
  if (!key || !from) throw new Error("MAIL_MODE=resend necesita RESEND_API_KEY y MAIL_FROM");
  const { subject, text, html } = message;
  const res = await fetchImpl("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject, text, html }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    // No se registra el destinatario ni el enlace: solo el estado.
    throw new Error(`Resend respondió ${res.status}`);
  }
}

/** Separa "Nombre <correo@dominio>" en nombre y correo. */
export function parseFrom(from: string) {
  const m = from.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  return m ? { name: m[1] || undefined, email: m[2].trim() } : { name: undefined, email: from.trim() };
}

/** Envía con la API transaccional de Brevo. Exportada para pruebas (fetchImpl reemplazable). */
export async function sendWithBrevo(
  to: string,
  url: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
  message: { subject: string; text: string; html: string } = magicLinkMessage(url),
) {
  const key = env.BREVO_API_KEY;
  const from = env.MAIL_FROM;
  if (!key || !from) throw new Error("MAIL_MODE=brevo necesita BREVO_API_KEY y MAIL_FROM");
  const { subject, text, html } = message;
  const res = await fetchImpl("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": key, "Content-Type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: parseFrom(from), to: [{ email: to }], subject, htmlContent: html, textContent: text }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Brevo respondió ${res.status}`);
}

export async function sendMagicLinkMail(to: string, url: string) {
  if (mailMode() === "brevo") return sendWithBrevo(to, url);
  if (mailMode() === "resend") return sendWithResend(to, url);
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

/**
 * La página /dev/correos (enlaces de acceso en pantalla) solo existe fuera de producción, sin importar MAIL_MODE
 * (corrección fase B). En una instalación de producción con correo local (pruebas en el propio equipo), el enlace
 * queda solo en el archivo del servidor y en su terminal.
 */
export function devMailPageAllowed(env: Record<string, string | undefined> = process.env) {
  return env.NODE_ENV !== "production";
}

/** Últimos correos de desarrollo (solo fuera de producción). */
export async function devMails(limit = 20): Promise<DevMail[]> {
  if (!devMailPageAllowed()) return [];
  return (await readLines<DevMail>(FILE)).slice(-limit).reverse();
}

/** Invitación a un grupo (fase C4). Sin datos de salud ni de otros integrantes; el enlace sirve una vez y vence. */
export function householdInviteMessage(url: string, groupName: string, inviter: string, hours: number) {
  const subject = `${inviter} te invita a «${groupName}» en eat4fun`;
  const text = `Hola:\n\n${inviter} te invitó a su grupo «${groupName}» en eat4fun para organizar comidas juntos. Cada persona mantiene su cuenta, sus objetivos y su diario privados.\n\nPara revisar la invitación entra con este mismo correo:\n${url}\n\nVence en ${hours} horas y sirve una sola vez. Si no la esperabas, ignora este correo.\n\neat4fun`;
  const safe = escapeHtml(url);
  const html = `<p>Hola:</p><p>${escapeHtml(inviter)} te invitó a su grupo «${escapeHtml(groupName)}» en eat4fun para organizar comidas juntos. Cada persona mantiene su cuenta, sus objetivos y su diario privados.</p><p><a href="${safe}">Revisar la invitación</a></p><p>Entra con este mismo correo. Vence en ${hours} horas y sirve una sola vez. Si no la esperabas, ignora este correo.</p><p>eat4fun</p>`;
  return { subject, text, html };
}

/** Envía una invitación. En modo local se guarda en el archivo del servidor, sin escribir el enlace en la consola. */
export async function sendHouseholdInviteMail(to: string, url: string, groupName: string, inviter: string, hours: number) {
  const message = householdInviteMessage(url, groupName, inviter, hours);
  if (mailMode() === "brevo") return sendWithBrevo(to, url, process.env, fetch, message);
  if (mailMode() === "resend") return sendWithResend(to, url, process.env, fetch, message);
  if (mailMode() !== "local") throw new Error(`MAIL_MODE=${mailMode()} todavía no está implementado`);
  if (!devMailAllowed()) throw new Error("El correo local solo funciona en una dirección privada");
  await appendLine(FILE, { at: new Date().toISOString(), to, subject: message.subject, url, kind: "invitacion" } satisfies DevMail);
}

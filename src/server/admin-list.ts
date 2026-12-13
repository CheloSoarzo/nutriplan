// Lista de administración (fase E1): un solo lugar para isAdmin (auth.ts) y el estado del panel (admin.ts).
type Env = Record<string, string | undefined>;

/**
 * Dominios de correo público: nunca sirven para dar administración por dominio. Con «@gmail.com» en ADMIN_EMAILS
 * cualquiera con una cuenta de Gmail sería administrador; esos valores se ignoran.
 */
export const PUBLIC_MAIL_DOMAINS = ["@gmail.com", "@googlemail.com", "@hotmail.com", "@outlook.com", "@live.com", "@yahoo.com", "@yahoo.es", "@icloud.com", "@me.com", "@proton.me", "@protonmail.com", "@aol.com", "@gmx.com"];

/**
 * Fase E (pedido del propietario): la administración es solo por identidades explícitas. ADMIN_EMAILS acepta
 * únicamente correos completos («nombre@dominio»); cualquier entrada por dominio («@eat4fun.cl») se ignora,
 * aunque el dominio sea propio, y se avisa una vez en el registro del servidor.
 */
let warned = false;
export function adminList(env: Env = process.env) {
  const all = (env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const exact = all.filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
  if (exact.length !== all.length && !warned) {
    warned = true;
    console.warn(`[auth] ADMIN_EMAILS: ${all.length - exact.length} entrada(s) que no son un correo completo se ignoran`);
  }
  return exact;
}

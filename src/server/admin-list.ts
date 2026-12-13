// Lista de administración (fase E1): un solo lugar para isAdmin (auth.ts) y el estado del panel (admin.ts).
type Env = Record<string, string | undefined>;

/**
 * Dominios de correo público: nunca sirven para dar administración por dominio. Con «@gmail.com» en ADMIN_EMAILS
 * cualquiera con una cuenta de Gmail sería administrador; esos valores se ignoran.
 */
export const PUBLIC_MAIL_DOMAINS = ["@gmail.com", "@googlemail.com", "@hotmail.com", "@outlook.com", "@live.com", "@yahoo.com", "@yahoo.es", "@icloud.com", "@me.com", "@proton.me", "@protonmail.com", "@aol.com", "@gmx.com"];

/** Correos completos o dominios propios («@eat4fun.cl») de ADMIN_EMAILS, en minúsculas, sin dominios públicos. */
export function adminList(env: Env = process.env) {
  return (env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .filter((x) => !(x.startsWith("@") && PUBLIC_MAIL_DOMAINS.includes(x)));
}

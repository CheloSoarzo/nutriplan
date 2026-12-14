// Reglas comunes de las API (fase B). Cada ruta declara qué necesita:
// - write: rechaza solicitudes de otro sitio (Origin ajeno).
// - access: cuenta habilitada (prueba o pagada). Ver, exportar o borrar lo propio NO lo exige (derechos de privacidad).
// - consent: consentimiento vigente para tratar datos de salud. Sin él no se procesa nada nuevo (diario, agua,
//   perfil, asistente); exportar, eliminar la cuenta, revocar y pedir ayuda siguen disponibles.
import { currentUser, type CurrentUser } from "./auth";
import { accessDenied } from "./access";
import { getConsents } from "./consent";
import { hasDatabase } from "./db";
import { foreignOrigin, privateJson, unauthorized } from "./session";

export const CONSENT_REQUIRED =
  "Necesitamos tu autorización para tratar tus datos de salud. Puedes darla de nuevo en Ajustes → Privacidad.";

export async function consentDenied(userId: string): Promise<Response | null> {
  if (!hasDatabase()) return null;
  const c = await getConsents(userId);
  return c.datos_salud.current
    ? null
    : privateJson({ error: CONSENT_REQUIRED, consentimiento: "datos_salud" }, { status: 403 });
}

export async function guard(
  request: Request,
  need: { write?: boolean; access?: boolean; consent?: boolean } = {},
): Promise<{ user: CurrentUser; response?: undefined } | { user?: undefined; response: Response }> {
  if (need.write) {
    const bad = foreignOrigin(request);
    if (bad) return { response: bad };
  }
  const user = await currentUser(request.headers);
  if (!user) return { response: unauthorized() };
  if (need.access) {
    const denied = await accessDenied(user);
    if (denied) return { response: denied };
  }
  if (need.consent) {
    const denied = await consentDenied(user.id);
    if (denied) return { response: denied };
  }
  return { user };
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

export const badRequest = (error = "Solicitud inválida", status = 400) => privateJson({ error }, { status });

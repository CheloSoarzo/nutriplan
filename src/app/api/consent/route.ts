// /api/consent — consentimientos de la persona de la sesión (datos de salud, IA en la nube), guardados en
// PostgreSQL con fecha y versión. Persisten al cerrar sesión, cambiar de navegador o de teléfono.
// No exige cuenta habilitada: revocar un permiso es un derecho aunque la cuenta esté pausada.
import { currentUser } from "@/server/auth";
import { foreignOrigin, privateJson, unauthorized } from "@/server/session";
import { aiCloudAvailable } from "@/server/features";
import { CONSENT_VERSION, getConsents, isConsentKind, setConsent } from "@/server/consent";

export async function GET(request: Request) {
  const user = await currentUser(request.headers);
  if (!user) return unauthorized();
  return privateJson({ consents: await getConsents(user.id), versions: CONSENT_VERSION, ia_disponible: aiCloudAvailable() });
}

export async function POST(request: Request) {
  const bad = foreignOrigin(request);
  if (bad) return bad;
  const user = await currentUser(request.headers);
  if (!user) return unauthorized();
  const body = (await request.json().catch(() => null)) as { kind?: unknown; granted?: unknown } | null;
  if (!body || !isConsentKind(body.kind) || typeof body.granted !== "boolean")
    return privateJson({ error: "Solicitud inválida" }, { status: 400 });
  return privateJson({ consents: await setConsent(user.id, body.kind, body.granted) });
}

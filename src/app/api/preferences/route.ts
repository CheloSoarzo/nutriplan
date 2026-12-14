// /api/preferences — selector de preferencias alimentarias (fase C1).
// - GET: solo sesión (ver lo propio siempre se permite).
// - PUT { items, version }: cuenta habilitada y consentimiento de datos de salud (las alergias e intolerancias lo son).
//   Reemplaza la lista completa; si otro dispositivo guardó antes → 409 con lo guardado.
import { guard, readJson } from "@/server/api-guard";
import { privateJson } from "@/server/session";
import { hasDatabase } from "@/server/db";
import { getPreferences, parsePreferences, PreferenceConflict, savePreferences } from "@/server/preferences";

export async function GET(request: Request) {
  const g = await guard(request);
  if (g.response) return g.response;
  if (!hasDatabase()) return privateJson({ items: [], version: 0, updatedAt: null });
  return privateJson(await getPreferences(g.user.id));
}

export async function PUT(request: Request) {
  const g = await guard(request, { write: true, access: true, consent: true });
  if (g.response) return g.response;
  const body = (await readJson(request)) as { items?: unknown; version?: unknown } | undefined;
  if (!body || typeof body !== "object" || typeof body.version !== "number" || !Number.isInteger(body.version) || body.version < 0)
    return privateJson({ error: "Solicitud inválida" }, { status: 400 });
  const parsed = parsePreferences(body.items);
  if ("problem" in parsed) return privateJson({ error: parsed.problem }, { status: 422 });
  try {
    return privateJson(await savePreferences(g.user.id, parsed.items, body.version));
  } catch (e) {
    if (e instanceof PreferenceConflict) return privateJson({ error: e.message, current: e.current }, { status: 409 });
    throw e;
  }
}

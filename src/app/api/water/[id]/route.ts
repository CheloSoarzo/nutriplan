// /api/water/[id] — corregir (con versión) o borrar un registro de agua.
import { localDate } from "@/core/dates";
import { badRequest, guard, readJson } from "@/server/api-guard";
import { deleteWater, parseWater, updateWater, WaterError } from "@/server/water";
import { privateJson } from "@/server/session";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Ctx) {
  const g = await guard(request, { write: true, access: true, consent: true });
  if (g.response) return g.response;
  const body = (await readJson(request)) as Record<string, unknown> | undefined;
  if (!body || typeof body.version !== "number") return badRequest("Falta la versión.");
  const parsed = parseWater(body, localDate(), true);
  if ("problem" in parsed) return badRequest(parsed.problem, 422);
  try {
    return privateJson({ entry: await updateWater(g.user.id, (await params).id, body.version, parsed.water) });
  } catch (e) {
    if (e instanceof WaterError) return privateJson({ error: e.message, current: e.current ?? null }, { status: e.status });
    throw e;
  }
}

export async function DELETE(request: Request, { params }: Ctx) {
  const g = await guard(request, { write: true, consent: true });
  if (g.response) return g.response;
  const ok = await deleteWater(g.user.id, (await params).id);
  return ok ? privateJson({ ok }) : privateJson({ error: "El registro ya no existe." }, { status: 404 });
}

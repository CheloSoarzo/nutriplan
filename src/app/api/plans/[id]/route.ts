// /api/plans/:id — ver una minuta (o una versión anterior), cambiarla con una operación estructurada (con vista
// previa, versión base e idempotencia) o archivarla. Nunca se aceptan escrituras libres.
import { guard, readJson } from "@/server/api-guard";
import { privateJson } from "@/server/session";
import { allowPlanOp, applyOp, archivePlan, getPlan, PlanError } from "@/server/plans";
import { recordEvent } from "@/server/events";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request);
  if (g.response) return g.response;
  const v = Number(new URL(request.url).searchParams.get("version"));
  const plan = await getPlan(g.user.id, (await params).id, Number.isInteger(v) && v > 0 ? v : undefined).catch(() => null);
  return plan ? privateJson({ plan }) : privateJson({ error: "No encontramos esa minuta." }, { status: 404 });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { write: true, access: true, consent: true });
  if (g.response) return g.response;
  if (!allowPlanOp(g.user.id, "cambio")) return privateJson({ error: "Demasiados cambios seguidos. Espera un minuto." }, { status: 429 });
  try {
    const t0 = Date.now();
    const body = (await readJson(request)) as { op?: unknown; preview?: unknown } | null;
    const r = await applyOp(g.user.id, (await params).id, body);
    if (body?.preview !== true && !(r as { duplicate?: boolean }).duplicate) {
      if (body?.op === "fun") void recordEvent("momento_fun_usado", g.user.id);
      else if (body?.op === "eat_out" || body?.op === "quick" || body?.op === "leftover" || body?.op === "training") void recordEvent("vida_real_usado", g.user.id);
    }
    return privateJson({ ...r, ms: Date.now() - t0 });
  } catch (e) {
    if (e instanceof PlanError) return privateJson({ error: e.message, ...e.extra }, { status: e.status });
    throw e;
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { write: true });
  if (g.response) return g.response;
  return (await archivePlan(g.user.id, (await params).id)) ? privateJson({ ok: true }) : privateJson({ error: "No encontramos esa minuta." }, { status: 404 });
}

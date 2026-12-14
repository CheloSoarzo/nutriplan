// /api/meal-prep/pdf — PDF imprimible del meal prep (sin IA). Se calcula con la minuta guardada y las opciones de la
// pantalla; no se guarda en cachés públicas.
import { guard } from "@/server/api-guard";
import { privateJson } from "@/server/session";
import { PdfBusy, withPdfSlot } from "@/server/pdf-queue";
import { allowPlanOp, PlanError } from "@/server/plans";
import { mealPrep } from "@/server/real-life";
import { renderPrepPdf } from "@/server/plan-pdf";
import { getState } from "@/server/user-state";
import { localDate, localTime } from "@/core/dates";

export async function GET(request: Request) {
  const g = await guard(request, { consent: true });
  if (g.response) return g.response;
  if (!allowPlanOp(g.user.id, "pdf")) return privateJson({ error: "Demasiadas descargas seguidas. Espera un minuto." }, { status: 429 });
  const sp = new URL(request.url).searchParams;
  const body = {
    plan: sp.get("plan"),
    cookDays: (sp.get("dias") ?? "").split(",").filter(Boolean),
    minutes: Number(sp.get("minutos")),
    maxPreps: Number(sp.get("max") || 4),
    freeze: sp.get("congelar") !== "0",
    daily: sp.get("diario") === "1",
  };
  try {
    const prep = await mealPrep(g.user.id, body);
    const name = sp.get("nombre") === "0" ? null : ((await getState(g.user.id)).body as { name?: string } | undefined)?.name ?? null;
    const now = new Date();
    const pdf = await withPdfSlot(() => renderPrepPdf(prep.result, {
      bw: sp.get("bn") === "1",
      name,
      generatedAt: `${localDate(now).split("-").reverse().join("-")} ${localTime(now)}`,
      planId: prep.planId,
      version: prep.version,
      start: prep.start,
      end: prep.end,
      inputs: prep.inputs,
    }));
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="meal-prep-${prep.start}.pdf"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    if (e instanceof PdfBusy) return privateJson({ error: e.message }, { status: 503, headers: { "Retry-After": "10" } });
    if (e instanceof PlanError) return privateJson({ error: e.message }, { status: e.status });
    return privateJson({ error: "No pudimos generar el PDF. Intenta de nuevo." }, { status: 500 });
  }
}

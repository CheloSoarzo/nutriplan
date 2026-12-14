// /api/household/plans/:id/pdf?formato=a|b|c|d|e — PDF del grupo, sin IA. Cantidades totales para cocinar; porciones
// individuales solo de quienes autorizaron mostrarlas; sin kcal, pesos ni objetivos. Privado (no-store).
import { guard } from "@/server/api-guard";
import { privateJson } from "@/server/session";
import { PdfBusy, withPdfSlot } from "@/server/pdf-queue";
import { allowPlanOp, PlanError } from "@/server/plans";
import { householdMealPrep, householdPdfData, isUuid } from "@/server/household-plans";
import { PDF_FILENAME, renderPlanPdf, renderPrepPdf, type PdfFormat } from "@/server/plan-pdf";
import { recordEvent } from "@/server/events";
import { loadBook } from "@/server/plans";
import { localDate, localTime } from "@/core/dates";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, { access: true });
  if (g.response) return g.response;
  if (!allowPlanOp(g.user.id, "pdf")) return privateJson({ error: "Demasiadas descargas seguidas. Espera un minuto." }, { status: 429 });
  const id = (await params).id;
  if (!isUuid(id)) return privateJson({ error: "No encontramos esa minuta del grupo." }, { status: 404 });
  const url = new URL(request.url);
  const sp = url.searchParams;
  const flag = (k: string, def: boolean) => (sp.has(k) ? sp.get(k) === "1" : def);
  const f = sp.get("formato") ?? "a";
  const now = new Date();
  const generatedAt = `${localDate(now).split("-").reverse().join("-")} ${localTime(now)}`;
  const t0 = Date.now();
  try {
    const data = await householdPdfData(g.user.id, id);
    let pdf: Buffer;
    let name: string;
    if (f === "e") {
      const prep = await householdMealPrep(g.user.id, id, {});
      pdf = await withPdfSlot(() => renderPrepPdf(prep.prep, {
        bw: flag("bn", false),
        name: null,
        group: data.group,
        generatedAt,
        planId: id,
        version: prep.plan.version,
        start: prep.plan.start,
        end: prep.plan.end,
        inputs: prep.options,
        distribution: prep.distribution.map((d) => ({
          date: d.date,
          label: d.label,
          title: d.title,
          servings: d.servings,
          lines: [
            ...(d.mine ? [`Tu porción: ${d.mine.join(", ")}`] : []),
            ...d.others.map((o) => `${o.name}: ${o.items.join(", ")}`),
            ...(d.hidden ? [`${d.hidden} ${d.hidden === 1 ? "porción privada" : "porciones privadas"}`] : []),
          ],
        })),
      }));
      name = `meal-prep-grupo-${prep.plan.start}`;
    } else {
      const format = (["a", "b", "c", "d"].includes(f) ? f : "a") as PdfFormat;
      pdf = await withPdfSlot(() => renderPlanPdf(
        data.plan,
        {
          format,
          bw: flag("bn", false),
          name: null,
          kcal: false,
          macros: false,
          times: flag("horas", true),
          equivalences: false,
          shopping: flag("compras", false),
          qr: flag("qr", false),
          appUrl: process.env.BETTER_AUTH_URL || url.origin,
          generatedAt,
          family: { group: data.group, qrPath: `/juntos/minuta/${id}` },
        },
        { book: loadBook(), foods: data.foods, shopping: data.shopping, alternatives: () => [] },
      ));
      name = `${PDF_FILENAME[format]}-grupo-${data.plan.start}`;
    }
    void recordEvent("pdf_grupo_descargado", g.user.id);
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${sp.get("descargar") === "1" ? "attachment" : "inline"}; filename="${name}${flag("bn", false) ? "-bn" : ""}.pdf"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
        "X-Generation-Ms": String(Date.now() - t0),
      },
    });
  } catch (e) {
    if (e instanceof PdfBusy) return privateJson({ error: e.message }, { status: 503, headers: { "Retry-After": "10" } });
    if (e instanceof PlanError) return privateJson({ error: e.message }, { status: e.status });
    return privateJson({ error: "No pudimos generar el PDF. Intenta de nuevo." }, { status: 500 });
  }
}

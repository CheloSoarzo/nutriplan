// /api/plans/:id/pdf — «Descargar mi minuta». Se genera en el servidor con los datos guardados (sin IA) y nunca se
// guarda en cachés públicas: Cache-Control private, no-store. Solo la persona dueña puede descargarla (RLS).
import { guard } from "@/server/api-guard";
import { privateJson } from "@/server/session";
import { allowPlanOp, pdfData } from "@/server/plans";
import { PDF_FILENAME, renderPlanPdf, type PdfFormat } from "@/server/plan-pdf";
import { isIsoDate, localDate, localTime } from "@/core/dates";
import { recordEvent } from "@/server/events";
import { acquirePdfSlot, PdfBusy } from "@/server/pdf-queue";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request);
  if (g.response) return g.response;
  if (!allowPlanOp(g.user.id, "pdf")) return privateJson({ error: "Demasiadas descargas seguidas. Espera un minuto." }, { status: 429 });
  const url = new URL(request.url);
  const sp = url.searchParams;
  const flag = (k: string, def: boolean) => (sp.has(k) ? sp.get(k) === "1" : def);
  const format = (["a", "b", "c", "d"].includes(sp.get("formato") ?? "") ? sp.get("formato") : "a") as PdfFormat;
  const from = isIsoDate(sp.get("desde")) ? sp.get("desde")! : undefined;
  const to = isIsoDate(sp.get("hasta")) ? sp.get("hasta")! : undefined;
  const v = Number(sp.get("version"));
  const t0 = Date.now();
  // Fase E3: datos y PDF dentro de un mismo turno de la cola (pocos a la vez). Un error de la base ya no se informa
  // como «no encontrada» (404) sino como «intenta de nuevo» (503).
  let release: () => void;
  try {
    release = await acquirePdfSlot();
  } catch (e) {
    if (e instanceof PdfBusy) return privateJson({ error: e.message }, { status: 503, headers: { "Retry-After": "10" } });
    throw e;
  }
  try {
    let data: Awaited<ReturnType<typeof pdfData>>;
    try {
      data = await pdfData(g.user.id, (await params).id, Number.isInteger(v) && v > 0 ? v : undefined, !from && !to);
    } catch (e) {
      console.error("[pdf] datos:", (e as { code?: string }).code ?? "error");
      return privateJson({ error: "No pudimos preparar el PDF. Intenta de nuevo en un momento." }, { status: 503 });
    }
    if (!data) return privateJson({ error: "No encontramos esa minuta." }, { status: 404 });
    const found = data;
    const now = new Date();
    try {
      const pdf = await renderPlanPdf(
        found.plan,
        {
          format,
          bw: flag("bn", false),
          name: flag("nombre", true) ? found.name : null,
          kcal: flag("kcal", true),
          macros: flag("macros", true),
          times: flag("horas", true),
          equivalences: flag("equiv", true),
          shopping: flag("compras", false),
          qr: flag("qr", false),
          from,
          to,
          appUrl: process.env.BETTER_AUTH_URL || url.origin,
          generatedAt: `${localDate(now).split("-").reverse().join("-")} ${localTime(now)}`,
        },
        found.pdf,
      );
      void recordEvent("pdf_descargado", g.user.id);
      const name = `${PDF_FILENAME[format]}-${data.plan.start}${flag("bn", false) ? "-bn" : ""}.pdf`;
      return new Response(new Uint8Array(pdf), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `${sp.get("descargar") === "1" ? "attachment" : "inline"}; filename="${name}"`,
          "Cache-Control": "private, no-store, max-age=0",
          "X-Content-Type-Options": "nosniff",
          "X-Generation-Ms": String(Date.now() - t0),
        },
      });
    } catch (e) {
      if (e instanceof PdfBusy) return privateJson({ error: e.message }, { status: 503, headers: { "Retry-After": "10" } });
      return privateJson({ error: "No pudimos generar el PDF. Intenta de nuevo." }, { status: 500 });
    }
  } finally {
    release();
  }
}

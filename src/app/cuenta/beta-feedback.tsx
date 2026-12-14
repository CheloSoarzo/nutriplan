import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { currentUser } from "@/server/auth";
import { recordFeedback, type FeedbackKind } from "@/server/beta";

// Beta privada (A6): evaluación breve al final de la prueba y aviso de errores o sugerencias en cualquier momento.
// Funciona aunque la prueba haya terminado (la página Mi cuenta siempre está disponible).
async function send(form: FormData) {
  "use server";
  const user = await currentUser(await headers());
  if (!user) redirect("/entrar");
  const kind = String(form.get("kind") ?? "") as FeedbackKind;
  if (!["evaluacion", "error", "sugerencia"].includes(kind)) redirect("/cuenta");
  const rating = Number(form.get("rating"));
  const parts = [form.get("bien"), form.get("mejorar"), form.get("body")].map((x) => String(x ?? "").trim()).filter(Boolean);
  const body = kind === "evaluacion" ? parts.map((p, i) => (parts.length > 1 ? `${i === 0 ? "Lo mejor" : "Mejorar"}: ${p}` : p)).join("\n") : parts.join("\n");
  const ok = await recordFeedback(user.id, { kind, rating: kind === "evaluacion" ? rating : null, body });
  redirect(`/cuenta?comentario=${ok ? "ok" : "error"}`);
}

const field = "mt-1 w-full rounded-2xl border border-line bg-surface p-3 text-[15px]";
const aviso = "No incluyas datos de salud (enfermedades, medicamentos, exámenes): solo tu opinión sobre la app.";

export function BetaEvaluation() {
  return (
    <form action={send} className="mt-6 rounded-3xl border border-line bg-surface p-4" data-testid="evaluacion-beta">
      <input type="hidden" name="kind" value="evaluacion" />
      <p className="text-[16px] font-semibold">Evaluación breve de la beta</p>
      <p className="mt-1 text-[13px] text-ink-3">Te toma un minuto y nos ayuda a corregir antes del lanzamiento. {aviso}</p>
      <fieldset className="mt-3">
        <legend className="text-[14px] font-semibold">¿Qué nota le pones a eat4fun? (1 a 5)</legend>
        <div className="mt-2 flex gap-2">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-line has-[:checked]:bg-accent">
              <input type="radio" name="rating" value={n} required className="sr-only" />
              {n}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="mt-3 block text-[14px] font-semibold">
        ¿Qué fue lo más útil?
        <textarea name="bien" maxLength={900} rows={2} className={field} />
      </label>
      <label className="mt-3 block text-[14px] font-semibold">
        ¿Qué mejorarías?
        <textarea name="mejorar" maxLength={900} rows={2} className={field} />
      </label>
      <button className="mt-3 h-11 w-full rounded-full bg-ink font-semibold text-surface">Enviar evaluación</button>
    </form>
  );
}

export function BetaReport() {
  return (
    <details className="mt-4 rounded-3xl border border-line bg-surface p-4" data-testid="comentario-beta">
      <summary className="cursor-pointer text-[15px] font-semibold">Reportar un error o dejar una sugerencia</summary>
      <form action={send} className="mt-3">
        <fieldset className="flex gap-4 text-[14px]">
          <legend className="sr-only">Tipo</legend>
          <label className="flex items-center gap-2">
            <input type="radio" name="kind" value="error" defaultChecked /> Error
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="kind" value="sugerencia" /> Sugerencia
          </label>
        </fieldset>
        <label className="mt-3 block text-[14px] font-semibold">
          Cuéntanos qué pasó o qué te gustaría
          <textarea name="body" required maxLength={2000} rows={3} className={field} />
        </label>
        <p className="mt-1 text-[12px] text-ink-3">{aviso}</p>
        <button className="mt-3 h-11 w-full rounded-full border border-line font-semibold">Enviar</button>
      </form>
    </details>
  );
}

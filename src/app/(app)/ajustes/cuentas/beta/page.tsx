import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Card, PageHeader, SectionTitle, cx } from "@/components/ui";
import { trialDays } from "@/core/access";
import { currentUser, isAdmin } from "@/server/auth";
import { adminActor } from "@/server/admin-audit";
import { betaOverview, inviteBeta, inviteOnly, recentFeedback, revokeInvite } from "@/server/beta";
import { usdToClp } from "@/ai/pricing";

export const dynamic = "force-dynamic";

const fecha = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "short", timeZone: "America/Santiago" }) : "—";

async function admin() {
  const u = await currentUser(await headers());
  if (!u || !isAdmin(u)) notFound();
  return u;
}

async function invite(form: FormData) {
  "use server";
  const actor = adminActor(await admin());
  const r = await inviteBeta(String(form.get("email") ?? ""), actor);
  revalidatePath("/ajustes/cuentas/beta");
  redirect(`/ajustes/cuentas/beta?r=${r.ok ? "ok" : r.reason}`);
}

async function withdraw(form: FormData) {
  "use server";
  const actor = adminActor(await admin());
  await revokeInvite(String(form.get("email") ?? ""), actor);
  revalidatePath("/ajustes/cuentas/beta");
  redirect("/ajustes/cuentas/beta?r=retirada");
}

const RESULT: Record<string, string> = {
  ok: "Invitación registrada. Ahora envíale el enlace eat4fun.cl/entrar a ese correo.",
  correo_invalido: "Ese correo no es válido.",
  cupo_completo: "El cupo de la beta está completo. Retira una invitación o pide ampliar el cupo.",
  ya_invitado: "Ese correo ya tiene una invitación vigente.",
  retirada: "Invitación retirada. Si la persona ya tenía cuenta, páusala en Cuentas.",
};

const FEATURE: Record<string, string> = {
  cuenta_creada: "Cuenta creada",
  onboarding_completo: "Perfil completo",
  minuta_generada: "Minutas generadas",
  minuta_grupo_generada: "Minutas de grupo",
  pdf_descargado: "PDF descargados",
  pdf_grupo_descargado: "PDF de grupo",
  comida_registrada: "Comidas registradas",
  vida_real_usado: "Modo vida real",
  momento_fun_usado: "Momento FUN",
  grupo_creado: "Grupos creados",
  invitacion_creada: "Invitaciones a grupos",
  invitacion_aceptada: "Invitaciones a grupos aceptadas",
  propuesta_aceptada: "Propuestas de grupo aceptadas",
  asistente_usado: "Mensajes al asistente",
};

// Panel de la beta privada (A6). Solo administración y uso: invitación, registro, actividad, IA, funciones y comentarios.
// Nunca muestra perfil, peso, diario, conversaciones ni respuestas de salud.
export default async function Beta({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  await admin();
  const { r } = await searchParams;
  const [{ summary: s, participants }, feedback] = await Promise.all([betaOverview(), recentFeedback(50)]);
  const rate = usdToClp();
  const stat = (label: string, value: string | number) => (
    <div className="rounded-2xl bg-surface-2 p-3">
      <p className="text-[12px] text-ink-3">{label}</p>
      <p className="text-[20px] font-semibold">{value}</p>
    </div>
  );
  return (
    <div className="mx-auto max-w-3xl px-4 pb-24">
      <PageHeader title="Beta privada" subtitle="Administración" back="/ajustes/cuentas" />
      {!inviteOnly() && (
        <p className="mb-4 rounded-2xl bg-danger/10 p-3 text-[14px]" role="alert">
          El registro NO está limitado a invitaciones (falta ACCESS_INVITE_ONLY=1 en el servidor).
        </p>
      )}
      {r && RESULT[r] && (
        <p className={cx("mb-4 rounded-2xl p-3 text-[14px]", r === "ok" || r === "retirada" ? "bg-accent/30" : "bg-danger/10")} role="status">
          {RESULT[r]}
        </p>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="beta-resumen">
        {stat("Invitaciones vigentes", `${s.invited} de ${s.cupo}`)}
        {stat("Registrados", s.registered)}
        {stat("Activos (7 días)", s.active7)}
        {stat("Días de uso promedio (7 d)", s.avgActiveDays7.toLocaleString("es-CL"))}
        {stat("IA (30 días)", `${s.aiCalls} resp.`)}
        {stat("Costo IA (30 días)", `~$${Math.round(s.aiUsd * rate).toLocaleString("es-CL")}`)}
        {stat("Errores reportados", s.errors)}
        {stat("Evaluaciones", s.avgRating != null ? `${s.evaluations} · nota ${s.avgRating.toLocaleString("es-CL")}` : s.evaluations)}
      </div>
      <p className="mt-2 text-[12px] text-ink-3">
        Prueba de {trialDays()} días desde que cada persona crea su cuenta. Costo en pesos estimado a ${rate.toLocaleString("es-CL")} por dólar.
      </p>

      <SectionTitle>Invitar</SectionTitle>
      <Card>
        <form action={invite} className="flex flex-col gap-2 sm:flex-row">
          <label className="sr-only" htmlFor="email">
            Correo de la persona invitada
          </label>
          <input id="email" name="email" type="email" required placeholder="correo@ejemplo.cl" className="h-11 flex-1 rounded-full border border-line bg-surface px-4 text-[15px]" />
          <button className="h-11 rounded-full bg-ink px-5 font-semibold text-surface">Invitar</button>
        </form>
        <p className="mt-2 text-[12px] text-ink-3">Solo personas adultas. La invitación permite crear cuenta con ese correo (enlace o Google).</p>
      </Card>

      <SectionTitle>Participantes</SectionTitle>
      <div className="space-y-2" data-testid="beta-participantes">
        {participants.length === 0 && <p className="text-[14px] text-ink-3">Aún no hay invitaciones.</p>}
        {participants.map((p) => (
          <Card key={p.email} className={p.revoked ? "opacity-60" : undefined}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-semibold">{p.name ?? p.email}</p>
                <p className="truncate text-[12px] text-ink-3">{p.email}</p>
              </div>
              <span className="shrink-0 rounded-full bg-surface-2 px-2.5 py-1 text-[12px] font-semibold">
                {p.revoked ? "Retirada" : p.userId ? (p.status === "suspended" ? "Pausada" : "Registrada") : "Invitada"}
              </span>
            </div>
            <p className="mt-1 text-[12px] text-ink-3">
              Invitada {fecha(p.invitedAt)}
              {p.activatedAt ? ` · activó ${fecha(p.activatedAt)}` : ""}
              {p.trialEndsAt ? ` · prueba hasta ${fecha(p.trialEndsAt)}` : ""}
              {p.userId ? ` · último uso ${fecha(p.lastSeen)} · ${p.activeDays7} de 7 días · IA ${p.aiCalls} resp. · ${p.feedback} comentarios` : ""}
            </p>
            {!p.revoked && (
              <form action={withdraw} className="mt-2">
                <input type="hidden" name="email" value={p.email} />
                <button className="h-9 rounded-full border border-danger/40 px-3 text-[13px] font-semibold text-danger">Retirar invitación</button>
              </form>
            )}
          </Card>
        ))}
      </div>
      <p className="mt-2 text-[12px] text-ink-3">Para extender la prueba de alguien, usa «Prueba +3 días» en Cuentas.</p>

      <SectionTitle>Funciones más usadas (30 días)</SectionTitle>
      <Card>
        {s.features.length === 0 ? (
          <p className="text-[14px] text-ink-3">Sin datos todavía.</p>
        ) : (
          <ul className="text-[14px]">
            {s.features.map((f) => (
              <li key={f.kind} className="flex justify-between border-b border-line py-1.5 last:border-0">
                <span>{FEATURE[f.kind] ?? f.kind}</span>
                <span className="font-semibold">{f.n}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <SectionTitle>Errores, sugerencias y evaluaciones</SectionTitle>
      <div className="space-y-2" data-testid="beta-comentarios">
        {feedback.length === 0 && <p className="text-[14px] text-ink-3">Aún no hay comentarios.</p>}
        {feedback.map((f, i) => (
          <Card key={i}>
            <p className="text-[12px] text-ink-3">
              {fecha(f.at)} · {f.name ?? "Cuenta eliminada"} · {{ evaluacion: "Evaluación", error: "Error", sugerencia: "Sugerencia" }[f.kind]}
              {f.rating ? ` · nota ${f.rating}` : ""}
            </p>
            {f.body && <p className="mt-1 whitespace-pre-line text-[14px]">{f.body}</p>}
          </Card>
        ))}
      </div>
    </div>
  );
}

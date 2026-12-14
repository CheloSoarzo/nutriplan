import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Card, PageHeader, SectionTitle, cx } from "@/components/ui";
import { accessMode, trialDays } from "@/core/access";
import { currentUser, isAdmin } from "@/server/auth";
import Link from "next/link";
import { changeAccess, type AccountListItem } from "@/server/access";
import { adminActor, recentAdminActions, recordAdminAction } from "@/server/admin-audit";
import { adminTotals, listAccountsPage } from "@/server/admin";

export const dynamic = "force-dynamic";

const fecha = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Santiago" }) : "—";

async function admin() {
  const u = await currentUser(await headers());
  if (!u || !isAdmin(u)) notFound();
  return u;
}

async function act(form: FormData) {
  "use server";
  const actor = adminActor(await admin());
  const id = String(form.get("id") ?? "");
  const what = String(form.get("what") ?? "");
  if (!id) return;
  if (what === "suspend") await changeAccess(id, { type: "suspend" }, actor);
  else if (what === "note") await changeAccess(id, { type: "note", note: String(form.get("note") ?? "") }, actor);
  else if (what === "forever") await changeAccess(id, { type: "activate", days: null }, actor);
  else if (what.startsWith("prueba+")) {
    const days = Number(what.slice(7));
    if (Number.isInteger(days) && days > 0 && days <= 30) await changeAccess(id, { type: "extend_trial", days }, actor);
    else await recordAdminAction({ actor, action: "extender_prueba", target: id, result: "rechazado", detail: { motivo: "dias_fuera_de_rango" } });
  }
  else {
    const days = Number(what);
    if (Number.isFinite(days) && days > 0 && days <= 400) await changeAccess(id, { type: "activate", days }, actor);
    else await recordAdminAction({ actor, action: "habilitar_dias", target: id, result: "rechazado", detail: { motivo: "dias_fuera_de_rango" } });
  }
  revalidatePath("/ajustes/cuentas");
}

const ESTADO: Record<AccountListItem["state"], [string, string]> = {
  admin: ["Administración", "bg-surface-2"],
  open: ["Abierta", "bg-surface-2"],
  trial: ["En prueba", "bg-accent/30"],
  paid: ["Pagada", "bg-accent"],
  active: ["Activa sin vencimiento", "bg-accent"],
  pending: ["Pendiente", "bg-danger/10"],
  trial_over: ["Prueba terminada", "bg-danger/10"],
  paid_over: ["Pago vencido", "bg-danger/10"],
  suspended: ["Pausada", "bg-danger/20"],
};

function Btn({ id, what, children, tone }: { id: string; what: string; children: React.ReactNode; tone?: "danger" }) {
  return (
    <form action={act}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="what" value={what} />
      <button
        className={cx(
          "h-9 rounded-full border px-3 text-[13px] font-semibold",
          tone === "danger" ? "border-danger/40 text-danger" : "border-line bg-surface",
        )}
      >
        {children}
      </button>
    </form>
  );
}

// Panel de habilitación de cuentas (pago presencial). Solo correos de ADMIN_EMAILS. Fase C4.3: paginación real en
// PostgreSQL, búsqueda, filtros, orden y totales reales (antes cargaba solo las 500 más recientes).
export default async function Cuentas({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await admin();
  const sp = await searchParams;
  const [page, totals, audit] = await Promise.all([listAccountsPage(sp), adminTotals(), recentAdminActions(20)]);
  const q = page.query;
  const mode = accessMode();
  const link = (over: Record<string, string | number | null>) => {
    const p = new URLSearchParams();
    const all = { q: q.q, state: q.state, plan: q.plan, from: q.from, to: q.to, sort: q.sort, page: q.page, ...over };
    for (const [k, v] of Object.entries(all)) if (v !== null && v !== "" && !(k === "page" && v === 1) && !(k === "state" && v === "todas") && !(k === "plan" && v === "todas") && !(k === "sort" && v === "recientes")) p.set(k, String(v));
    const s = p.toString();
    return `/ajustes/cuentas${s ? `?${s}` : ""}`;
  };
  const sel = "h-11 rounded-xl border border-line bg-surface px-2 text-[14px]";

  return (
    <div>
      <PageHeader title="Cuentas" subtitle="Administración" back="/ajustes" right={
          <div className="flex gap-2">
            <Link href="/ajustes/cuentas/beta" className="rounded-xl bg-surface-2 px-3 py-2 text-[13px] font-semibold">Resumen</Link>
            <Link href="/ajustes/cuentas/comercial" className="rounded-xl bg-surface-2 px-3 py-2 text-[13px] font-semibold">Modalidades</Link>
          </div>
        } />
      <div className="grid grid-cols-3 gap-2 text-center" data-testid="admin-totales">
        {[
          [totals.accounts.total, "cuentas"],
          [totals.accounts.allowed, "con acceso"],
          [totals.accounts.blocked, "sin acceso"],
          [totals.groups.total, "grupos"],
          [totals.groups.members, "en grupos"],
          [totals.groups.pendingInvites, "invitaciones pendientes"],
        ].map(([n, l]) => (
          <div key={l as string} className="rounded-2xl bg-surface-2 px-2 py-2">
            <p className="text-[20px] font-semibold">{(n as number).toLocaleString("es-CL")}</p>
            <p className="text-[11px] text-ink-3">{l}</p>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[12px] text-ink-3">
        Modo: {mode === "trial" ? `prueba de ${trialDays()} días y luego activación` : mode === "closed" ? "toda cuenta nueva espera activación" : "abierto"}. Dúo: {totals.groups.duo} · Familia: {totals.groups.familia}. {totals.subscriptions.note}
      </p>

      <form className="mt-3 space-y-2" data-testid="admin-filtros">
        <input name="q" defaultValue={q.q} placeholder="Buscar por nombre o correo" className="h-11 w-full rounded-full border border-line bg-surface px-4 text-[15px] outline-none placeholder:text-ink-3" />
        <div className="grid grid-cols-3 gap-2">
          <select name="state" defaultValue={q.state} className={sel} aria-label="Estado">
            {[["todas", "Todos los estados"], ["con_acceso", "Con acceso"], ["sin_acceso", "Sin acceso"], ["prueba", "En prueba"], ["pagada", "Pagada"], ["sin_vencimiento", "Sin vencimiento"], ["pausada", "Pausada"], ["vencida", "Vencida"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <select name="plan" defaultValue={q.plan} className={sel} aria-label="Modalidad">
            {[["todas", "Todas"], ["sin_grupo", "Sin grupo"], ["grupo", "En grupo"], ["duo", "Dúo"], ["familia", "Familia"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <select name="sort" defaultValue={q.sort} className={sel} aria-label="Orden">
            {[["recientes", "Recientes"], ["antiguas", "Antiguas"], ["nombre", "Nombre"], ["correo", "Correo"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
          <label className="text-[12px] text-ink-3">Creadas desde<input type="date" name="from" defaultValue={q.from ?? ""} className={cx(sel, "w-full")} /></label>
          <label className="text-[12px] text-ink-3">hasta<input type="date" name="to" defaultValue={q.to ?? ""} className={cx(sel, "w-full")} /></label>
          <button className="mt-4 h-11 rounded-xl bg-accent px-4 text-[14px] font-semibold text-accent-ink">Filtrar</button>
        </div>
      </form>

      <SectionTitle>
        {page.total.toLocaleString("es-CL")} {page.total === 1 ? "cuenta" : "cuentas"} · página {page.page} de {page.pages}
      </SectionTitle>
      <div className="space-y-3" data-testid="admin-lista">
        {page.items.map((a) => {
          const [label, tone] = ESTADO[a.state];
          return (
            <Card key={a.id} className="space-y-2" data-testid="admin-cuenta">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-semibold">{a.name || a.email}</p>
                  <p className="truncate text-[13px] text-ink-3">{a.email}</p>
                </div>
                <span className={cx("shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold", tone)}>{label}</span>
              </div>
              <p className="text-[12px] text-ink-3">
                Creada {fecha(a.createdAt)}
                {a.state === "trial" || a.state === "trial_over" ? ` · prueba hasta ${fecha(a.trialEndsAt)}` : ""}
                {a.paidUntil ? ` · pagado hasta ${fecha(a.paidUntil)}` : ""}
                {a.group ? ` · grupo «${a.group.name}» (${a.group.tier}, ${a.group.members} ${a.group.members === 1 ? "persona" : "personas"}${a.group.role === "propietario" ? ", administra" : ""})` : ""}
                {a.ai.answers ? ` · IA este mes: ${a.ai.answers} respuestas, ~$${a.ai.clpMonth.toLocaleString("es-CL")} (estimado)` : ""}
              </p>
              {a.state !== "admin" && (
                <div className="flex flex-wrap gap-2">
                  {(a.state === "trial" || a.state === "trial_over") && (
                    <Btn id={a.id} what="prueba+3">Prueba +3 días</Btn>
                  )}
                  <Btn id={a.id} what="30">+30 días</Btn>
                  <Btn id={a.id} what="90">+90 días</Btn>
                  <Btn id={a.id} what="forever">Sin vencimiento</Btn>
                  {a.status !== "suspended" && (
                    <Btn id={a.id} what="suspend" tone="danger">
                      Pausar
                    </Btn>
                  )}
                </div>
              )}
              <form action={act} className="flex gap-2">
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="what" value="note" />
                <input
                  name="note"
                  defaultValue={a.note ?? ""}
                  maxLength={200}
                  placeholder="Nota (ej. pagó efectivo 11/12)"
                  className="h-9 min-w-0 flex-1 rounded-full border border-line bg-surface px-3 text-[13px] outline-none placeholder:text-ink-3"
                />
                <button className="h-9 rounded-full px-3 text-[13px] font-semibold text-accent-strong">Guardar</button>
              </form>
            </Card>
          );
        })}
        {page.items.length === 0 && <p className="text-[14px] text-ink-3">No hay cuentas con esos filtros.</p>}
      </div>
      <nav className="mt-4 flex items-center justify-between text-[14px] font-semibold" aria-label="Páginas">
        {page.page > 1 ? <Link href={link({ page: page.page - 1 })} className="flex h-11 items-center rounded-xl border border-line px-4" data-testid="admin-anterior">Anterior</Link> : <span />}
        <span className="text-[12px] font-normal text-ink-3">{page.ms} ms</span>
        {page.page < page.pages ? <Link href={link({ page: page.page + 1 })} className="flex h-11 items-center rounded-xl border border-line px-4" data-testid="admin-siguiente">Siguiente</Link> : <span />}
      </nav>
      {totals.events30d.length > 0 && (
        <>
          <SectionTitle>Uso real (últimos 30 días)</SectionTitle>
          <Card className="divide-y divide-line p-0 text-[13px]" data-testid="admin-eventos">
            {totals.events30d.map((e) => (
              <div key={e.kind} className="flex justify-between px-4 py-2">
                <span>{EVENT_LABEL[e.kind] ?? e.kind}</span>
                <span className="text-ink-3">
                  {e.count} · {e.users} {e.users === 1 ? "persona" : "personas"}
                </span>
              </div>
            ))}
          </Card>
          <p className="mt-1 px-1 text-[11px] text-ink-3">Eventos sin datos de salud, con identificadores cifrados. No incluye conversiones: aún no hay cobros.</p>
        </>
      )}
      <SectionTitle>Registro de acciones de administración</SectionTitle>
      <Card className="divide-y divide-line p-0" data-testid="admin-auditoria">
        {audit.length === 0 && <p className="p-3 text-[13px] text-ink-3">Aún no hay acciones registradas.</p>}
        {audit.map((a, i) => (
          <div key={i} className="px-3 py-2 text-[12px]">
            <p className="font-semibold">
              {AUDIT_LABEL[a.action]} · <span className={a.result === "ok" ? "" : "text-danger"}>{a.result}</span>
            </p>
            <p className="text-ink-3">
              {new Date(a.at).toLocaleString("es-CL", { timeZone: "America/Santiago" })} · {a.actor.replace(/^admin:/, "")}
              {a.target ? ` · cuenta ${a.target.slice(0, 12)}` : ""}
            </p>
          </div>
        ))}
      </Card>
      <p className="mt-1 px-1 text-[11px] text-ink-3">Solo se agrega; no se puede editar ni borrar. Sin notas, datos de salud ni credenciales. Se conserva 24 meses.</p>
    </div>
  );
}

const AUDIT_LABEL: Record<string, string> = {
  habilitar_dias: "Habilitar por días",
  habilitar_sin_vencimiento: "Habilitar sin vencimiento",
  pausar: "Pausar cuenta",
  editar_nota: "Editar nota",
  config_comercial: "Configuración comercial",
  invitar_beta: "Invitar a la beta",
  revocar_invitacion: "Retirar invitación",
  extender_prueba: "Extender prueba",
};

const EVENT_LABEL: Record<string, string> = {
  cuenta_creada: "Cuentas creadas",
  onboarding_completo: "Perfil completo",
  minuta_generada: "Minutas generadas",
  minuta_grupo_generada: "Minutas de grupo",
  pdf_descargado: "PDF descargados",
  pdf_grupo_descargado: "PDF de grupo",
  comida_registrada: "Comidas registradas",
  vida_real_usado: "Modo vida real",
  momento_fun_usado: "Momento FUN",
  grupo_creado: "Grupos creados",
  invitacion_creada: "Invitaciones enviadas",
  invitacion_aceptada: "Invitaciones aceptadas",
  propuesta_aceptada: "Propuestas de grupo aceptadas",
  ia_respuesta: "Respuestas con IA",
};

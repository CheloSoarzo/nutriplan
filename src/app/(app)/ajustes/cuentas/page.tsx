import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Card, PageHeader, SectionTitle, cx } from "@/components/ui";
import { accessMode, trialDays } from "@/core/access";
import { currentUser, isAdmin } from "@/server/auth";
import { changeAccess, listAccounts, type AccountListItem } from "@/server/access";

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
  const me = await admin();
  const id = String(form.get("id") ?? "");
  const what = String(form.get("what") ?? "");
  if (!id) return;
  if (what === "suspend") await changeAccess(id, { type: "suspend" }, me.email);
  else if (what === "note") await changeAccess(id, { type: "note", note: String(form.get("note") ?? "") }, me.email);
  else if (what === "forever") await changeAccess(id, { type: "activate", days: null }, me.email);
  else {
    const days = Number(what);
    if (Number.isFinite(days) && days > 0 && days <= 400) await changeAccess(id, { type: "activate", days }, me.email);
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

// Panel de habilitación de cuentas (pago presencial). Solo correos de ADMIN_EMAILS.
export default async function Cuentas({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await admin();
  const { q = "" } = await searchParams;
  const all = await listAccounts();
  const term = q.trim().toLowerCase();
  const list = term ? all.filter((a) => a.email.toLowerCase().includes(term) || a.name.toLowerCase().includes(term)) : all;
  const mode = accessMode();
  const activas = all.filter((a) => a.allowed).length;

  return (
    <main>
      <PageHeader title="Cuentas" subtitle="Administración" back="/ajustes" />
      <p className="text-[14px] text-ink-2">
        {all.length} cuentas · {activas} con acceso. Modo:{" "}
        {mode === "trial" ? `prueba de ${trialDays()} días y luego activación` : mode === "closed" ? "toda cuenta nueva espera activación" : "abierto"}.
      </p>
      <form className="mt-3">
        <input
          name="q"
          defaultValue={q}
          placeholder="Buscar por nombre o correo"
          className="h-11 w-full rounded-full border border-line bg-surface px-4 text-[15px] outline-none placeholder:text-ink-3"
        />
      </form>

      <SectionTitle>Lista</SectionTitle>
      <div className="space-y-3">
        {list.map((a) => {
          const [label, tone] = ESTADO[a.state];
          return (
            <Card key={a.id} className="space-y-2">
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
              </p>
              {a.state !== "admin" && (
                <div className="flex flex-wrap gap-2">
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
        {list.length === 0 && <p className="text-[14px] text-ink-3">No hay cuentas con ese texto.</p>}
      </div>
    </main>
  );
}

"use client";

// «Comamos juntos» (fase C4): grupo de pareja o familia de personas adultas, cada una con su cuenta. Lo privado
// (peso, objetivos, diario, salud, conversaciones) nunca se comparte; cada persona decide qué autoriza y puede
// revocarlo. Quien administra el grupo no ve datos privados de nadie.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDays, Copy, Crown, Package, ShieldCheck, ShoppingCart, UserMinus, Users } from "lucide-react";
import { Card, Chip, PageHeader, SectionTitle, cx } from "@/components/ui";
import { Choice, ErrorNote, Saved } from "@/components/real-life";
import { ConfirmButton, ConsentBox, Toggle } from "@/components/household-ui";
import {
  createHousehold,
  createInvite,
  deleteHousehold,
  getHousehold,
  HOUSEHOLD_CHANGED,
  leaveHousehold,
  removeMember,
  revokeInvite,
  setPermissions,
  setTier,
  transferOwnership,
  updateMe,
  type CreatedInvite,
  type HouseholdView,
  type TierView,
} from "@/components/household-client";

const input = "mt-1 h-11 w-full rounded-xl border border-line bg-surface px-3 text-[15px] text-ink";
const btn = "h-11 w-full rounded-xl bg-accent text-[14px] font-semibold text-accent-ink disabled:opacity-40";
const btn2 = "h-11 rounded-xl border border-line bg-surface px-3 text-[13px] font-semibold disabled:opacity-40";

export default function Juntos() {
  const [hh, setHh] = useState<HouseholdView | null | undefined>(undefined);
  const [tiers, setTiers] = useState<TierView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Crear
  const [name, setName] = useState("");
  const [display, setDisplay] = useState("");
  const [consent, setConsent] = useState(false);
  const [tier, setTierChoice] = useState<"duo" | "familia">("duo");
  // Invitar
  const [channel, setChannel] = useState<"enlace" | "codigo" | "correo">("enlace");
  const [email, setEmail] = useState("");
  const [created, setCreated] = useState<CreatedInvite | null>(null);
  // Zona de cuidado
  const [confirmName, setConfirmName] = useState("");

  const load = useCallback(async () => {
    const r = await getHousehold();
    if (r.ok) {
      setHh(r.household);
      setTiers(r.tiers);
    } else {
      setHh(null);
      setError(r.error);
    }
  }, []);
  useEffect(() => {
    void load();
    window.addEventListener(HOUSEHOLD_CHANGED, load);
    return () => window.removeEventListener(HOUSEHOLD_CHANGED, load);
  }, [load]);

  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>, ok?: string) => {
    setBusy(true);
    setError(null);
    setMsg(null);
    const r = await fn();
    setBusy(false);
    if (!r.ok) setError((r as { error: string }).error);
    else if (ok) setMsg(ok);
    return r.ok;
  };

  if (hh === undefined) return <main><PageHeader title="Comamos juntos" back="/plan" /><p className="text-[14px] text-ink-3">Cargando…</p></main>;

  if (!hh)
    return (
      <main>
        <PageHeader title="Comamos juntos" subtitle="Pareja o familia" back="/plan" />
        <Card className="space-y-2 py-4">
          <p className="text-[15px] font-semibold">Planifiquen juntos, cada uno con su porción.</p>
          <ul className="list-disc space-y-1 pl-5 text-[14px] text-ink-2">
            <li>Una minuta común con cantidades distintas para cada persona, según su perfil.</li>
            <li>Lista de compras y despensa compartidas, sin contar doble.</li>
            <li>Cada persona registra solo lo suyo. Nadie ve el peso, los objetivos ni el diario de otra.</li>
            <li>Solo personas adultas con su propia cuenta.</li>
          </ul>
        </Card>
        {error && <ErrorNote>{error}</ErrorNote>}
        <SectionTitle>Crear un grupo</SectionTitle>
        <Card className="space-y-3 py-3">
          <label className="block text-[13px] text-ink-3">
            Nombre del grupo
            <input data-testid="grupo-nombre" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Ej.: Casa Soto" className={input} />
          </label>
          <label className="block text-[13px] text-ink-3">
            Cómo te verán en el grupo
            <input data-testid="grupo-mi-nombre" value={display} onChange={(e) => setDisplay(e.target.value)} maxLength={40} placeholder="Ej.: Cami" className={input} />
          </label>
          <div className="grid grid-cols-2 gap-1">
            {tiers
              .filter((t) => t.tier !== "individual")
              .map((t) => (
                <Choice key={t.tier} on={tier === t.tier} onClick={() => setTierChoice(t.tier as "duo" | "familia")} testId={`modalidad-${t.tier}`}>
                  {t.tier === "duo" ? "Pareja" : "Familia"} · hasta {t.maxMembers}
                </Choice>
              ))}
          </div>
          <ConsentBox on={consent} onChange={setConsent} />
          <button data-testid="grupo-crear" disabled={busy || !name.trim() || !display.trim()} className={btn} onClick={() => run(() => createHousehold({ name, displayName: display, consent, tier }), "Grupo creado. Ahora invita a quien quieras.")}>
            Crear grupo
          </button>
          <p className="text-[12px] text-ink-3">
            Modalidades preliminares: {tiers.map((t) => `${t.label} (${t.maxMembers} ${t.maxMembers === 1 ? "persona" : "personas"}, $${t.priceClpMonth.toLocaleString("es-CL")})`).join(" · ")}. Aún no se cobra ninguna.
          </p>
        </Card>
        <Link href="/juntos/unirse" data-testid="tengo-invitacion" className="mt-3 flex h-11 items-center justify-center rounded-xl border border-line text-[14px] font-semibold">
          Tengo un código de invitación
        </Link>
      </main>
    );

  const me = hh.me;
  const owner = me.role === "propietario";
  const others = hh.members.filter((m) => !m.me);
  const pending = (hh.invites ?? []).filter((i) => i.state === "vigente");
  return (
    <main>
      <PageHeader title={hh.name} subtitle={`Comamos juntos · ${hh.tierLabel}`} back="/plan" />
      {hh.state !== "ok" && (
        <p className="rounded-2xl bg-amber-500/15 p-3 text-[13px]" role="alert">
          {hh.state === "restringido"
            ? "El grupo está en modo restringido: pueden ver y exportar todo, pero no crear minutas ni editar compras compartidas. Ningún dato se borra."
            : "El grupo tiene más integrantes que su modalidad. Lo compartido queda en solo lectura hasta ajustar."}
        </p>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}
      {msg && <Saved>{msg}</Saved>}

      <div className="mt-2 grid grid-cols-2 gap-2">
        <Link href="/juntos/minuta" data-testid="ir-minuta-grupo" className="flex items-center gap-2 rounded-2xl bg-accent px-3 py-3 text-[14px] font-semibold text-accent-ink">
          <CalendarDays className="size-4" /> Minuta del grupo
        </Link>
        <Link href="/juntos/compras" data-testid="ir-compras-grupo" className="flex items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-3 text-[14px] font-semibold">
          <ShoppingCart className="size-4" /> Compras
        </Link>
        <Link href="/juntos/despensa" data-testid="ir-despensa-grupo" className="col-span-2 flex items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-3 text-[14px] font-semibold">
          <Package className="size-4" /> Despensa compartida
        </Link>
      </div>

      <SectionTitle>Integrantes ({hh.members.length} de {hh.capacity})</SectionTitle>
      <Card className="divide-y divide-line p-0">
        {hh.members.map((m) => (
          <div key={m.userId} className="px-4 py-3" data-testid="integrante">
            <div className="flex items-center gap-2">
              <Users className="size-4 text-ink-3" />
              <p className="min-w-0 flex-1 truncate text-[15px] font-semibold">
                {m.displayName}
                {m.me && <span className="font-normal text-ink-3"> (tú)</span>}
              </p>
              {m.role === "propietario" && (
                <Chip>
                  <Crown className="size-3" /> Administra
                </Chip>
              )}
              {!m.consented && <Chip tone="warn">Sin porciones automáticas</Chip>}
            </div>
            {owner && !m.me && (
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                <Choice on={m.canEditShopping} onClick={() => void run(() => setPermissions(m.userId, { canEditShopping: !m.canEditShopping }))}>
                  Edita compras
                </Choice>
                <Choice on={m.canEditPantry} onClick={() => void run(() => setPermissions(m.userId, { canEditPantry: !m.canEditPantry }))}>
                  Edita despensa
                </Choice>
                <ConfirmButton className={btn2} disabled={busy} testId="transferir" question={`¿Entregar la administración a ${m.displayName}? Tú quedas como integrante.`} confirmLabel="Entregar" onConfirm={() => void run(() => transferOwnership(m.userId), "Administración entregada.")}>
                  Hacer admin.
                </ConfirmButton>
                <ConfirmButton className={cx(btn2, "text-danger")} disabled={busy} testId="quitar" danger question={`¿Quitar a ${m.displayName} del grupo? Su cuenta, su diario y su minuta personal siguen intactos.`} confirmLabel="Quitar" onConfirm={() => void run(() => removeMember(m.userId), "Integrante quitado.")}>
                  <UserMinus className="mr-1 inline size-4" /> Quitar
                </ConfirmButton>
              </div>
            )}
          </div>
        ))}
      </Card>
      <p className="mt-2 px-1 text-[12px] text-ink-3">Solo ves el nombre que cada persona eligió. Nadie, ni quien administra, puede ver peso, objetivos, diario, salud o conversaciones de otra persona.</p>

      {owner && (
        <div className="mt-2 grid grid-cols-2 gap-1" data-testid="cambiar-modalidad">
          {(["duo", "familia"] as const).map((t) => (
            <Choice key={t} on={hh.tier === t} onClick={() => hh.tier !== t && void run(() => setTier(t), `Modalidad: ${t === "duo" ? "Pareja (2)" : "Familia (4)"}.`)}>
              {t === "duo" ? "Pareja · 2" : "Familia · 4"}
            </Choice>
          ))}
        </div>
      )}

      {owner && (
        <>
          <SectionTitle>Invitar</SectionTitle>
          <Card className="space-y-2 py-3">
            {hh.members.length >= hh.capacity ? (
              <p className="text-[14px] text-ink-2">El grupo está completo ({hh.capacity} personas en {hh.tierLabel}).</p>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-1">
                  {(["enlace", "codigo", "correo"] as const).map((c) => (
                    <Choice key={c} on={channel === c} onClick={() => setChannel(c)} testId={`invitar-${c}`}>
                      {c === "enlace" ? "Enlace" : c === "codigo" ? "Código" : "Correo"}
                    </Choice>
                  ))}
                </div>
                {channel === "correo" && (
                  <label className="block text-[13px] text-ink-3">
                    Correo de la persona (solo esa cuenta podrá aceptar)
                    <input data-testid="invitar-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
                  </label>
                )}
                <button
                  data-testid="invitar-crear"
                  disabled={busy || (channel === "correo" && !email.trim())}
                  className={btn}
                  onClick={async () => {
                    setCreated(null);
                    setBusy(true);
                    setError(null);
                    const r = await createInvite({ channel, ...(channel === "correo" ? { email: email.trim() } : {}) });
                    setBusy(false);
                    if (!r.ok) return setError(r.error);
                    setCreated(r);
                    setEmail("");
                  }}
                >
                  {channel === "correo" ? "Enviar invitación" : "Crear invitación"}
                </button>
                {created && <InviteShown inv={created} />}
                <p className="text-[12px] text-ink-3">Cada invitación sirve una sola vez y vence. No ocupa un cupo hasta que la persona acepta.</p>
              </>
            )}
            {pending.length > 0 && (
              <div className="space-y-1 pt-1">
                <p className="text-[13px] font-semibold text-ink-3">Pendientes</p>
                {pending.map((i) => (
                  <div key={i.id} className="flex items-center gap-2 text-[13px]" data-testid="invitacion-pendiente">
                    <span className="min-w-0 flex-1 truncate">
                      {i.channel === "correo" ? i.email : i.channel === "codigo" ? "Código" : "Enlace"} · vence {new Date(i.expiresAt).toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short", hourCycle: "h23" })}
                    </span>
                    <button className="h-11 px-2 font-semibold text-danger" onClick={() => void run(() => revokeInvite(i.id), "Invitación revocada.")}>
                      Revocar
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </>
      )}

      <SectionTitle>Mi privacidad en el grupo</SectionTitle>
      <Card className="space-y-2 py-3" data-testid="mi-privacidad">
        <label className="block text-[13px] text-ink-3">
          Mi nombre en el grupo
          <NameField value={me.displayName} onSave={(v) => run(() => updateMe({ displayName: v, version: me.version }), "Nombre actualizado.")} />
        </label>
        <Toggle
          on={me.consented}
          testId="privacidad-consentimiento"
          title="Usar mi perfil para calcular mis porciones"
          sub={me.consented ? "Puedes revocarlo: tus porciones y las propuestas pendientes que lo usaban se invalidan al instante. Tu diario no cambia." : "Sin esto, no recibes porciones automáticas en el grupo."}
          onClick={() => void run(() => updateMe({ consent: !me.consented, version: me.version }), me.consented ? "Consentimiento revocado: tus porciones del grupo y las propuestas que las usaban quedaron invalidadas." : "Consentimiento activo.")}
        />
        <Toggle on={me.sharePortions} testId="privacidad-porciones" title="Mostrar mis porciones al grupo" sub="Por defecto, nadie ve cuánto comes tú." onClick={() => void run(() => updateMe({ sharePortions: !me.sharePortions, version: me.version }))} />
        <Toggle on={me.shareTrainings} title="Usar mis entrenamientos para planificar" sub="Solo fecha, deporte y duración; nadie ve el detalle." onClick={() => void run(() => updateMe({ shareTrainings: !me.shareTrainings, version: me.version }))} />
        <Toggle on={me.includeIndividual} title="Sumar mis comidas individuales a las compras del grupo" sub="Se suma por alimento, sin decir de quién es cada cantidad." onClick={() => void run(() => updateMe({ includeIndividual: !me.includeIndividual, version: me.version }))} />
        <p className="flex gap-2 text-[12px] text-ink-3">
          <ShieldCheck className="size-4 shrink-0" />
          Ojo: las cantidades totales o las variantes de un plato pueden dejar deducir algo de otra persona (por ejemplo, que no come gluten). No podemos prometer anonimato absoluto dentro de un grupo.
        </p>
      </Card>

      <SectionTitle>Salir o eliminar</SectionTitle>
      <Card className="space-y-2 py-3">
        {(!owner || others.length === 0) && (
          <ConfirmButton
            testId="grupo-salir"
            className={cx(btn2, "w-full")}
            disabled={busy}
            question={owner ? "Eres la única persona: salir elimina el grupo. ¿Seguir?" : "¿Salir del grupo? Tu cuenta, diario, objetivos y preferencias siguen intactos; dejas de ver lo compartido."}
            confirmLabel="Salir"
            danger
            onConfirm={() => void run(() => leaveHousehold(), "Saliste del grupo.")}
          >
            Salir del grupo
          </ConfirmButton>
        )}
        {owner && others.length > 0 && <p className="text-[13px] text-ink-2">Para salir, primero entrega la administración a otra persona.</p>}
        {owner && (
          <>
            <label className="block text-[13px] text-ink-3">
              Para eliminar el grupo, escribe su nombre exacto
              <input data-testid="grupo-eliminar-nombre" value={confirmName} onChange={(e) => setConfirmName(e.target.value)} className={input} />
            </label>
            <button data-testid="grupo-eliminar" className={cx(btn2, "w-full text-danger")} disabled={busy || confirmName !== hh.name} onClick={() => void run(() => deleteHousehold(confirmName), "Grupo eliminado.")}>
              Eliminar grupo
            </button>
            <p className="text-[12px] text-ink-3">Se borran la minuta, las compras y la despensa compartidas. Las cuentas, diarios y minutas personales de cada persona no se tocan.</p>
          </>
        )}
      </Card>
    </main>
  );
}

function NameField({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <span className="flex gap-2">
      <input value={v} onChange={(e) => setV(e.target.value)} maxLength={40} className={input} />
      {v.trim() && v !== value && (
        <button className="mt-1 h-11 rounded-xl bg-accent px-3 text-[13px] font-semibold text-accent-ink" onClick={() => onSave(v)}>
          Guardar
        </button>
      )}
    </span>
  );
}

function InviteShown({ inv }: { inv: CreatedInvite }) {
  const [copied, setCopied] = useState(false);
  const text = inv.url ?? inv.code ?? "";
  return (
    <div className="rounded-xl border border-accent bg-accent/10 p-3 text-[13px]" data-testid="invitacion-creada">
      {inv.channel === "correo" ? (
        <p>Enviamos la invitación a {inv.sentTo}. Solo podrá aceptarla con una cuenta de ese correo.</p>
      ) : (
        <>
          <p className="font-semibold">{inv.channel === "codigo" ? "Código de invitación" : "Enlace de invitación"} (se muestra una sola vez)</p>
          <p data-testid="invitacion-secreto" className={cx("mt-1 select-all break-all font-mono", inv.channel === "codigo" && "text-[22px] tracking-widest")}>
            {text}
          </p>
          <button
            className="mt-2 inline-flex h-11 items-center gap-1 font-semibold text-accent-strong"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text);
                setCopied(true);
              } catch {}
            }}
          >
            <Copy className="size-4" /> {copied ? "Copiado" : "Copiar"}
          </button>
          <p className="text-[12px] text-ink-3">Compártelo solo con la persona que invitas. Vence {new Date(inv.expiresAt).toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short", hourCycle: "h23" })}.</p>
        </>
      )}
    </div>
  );
}

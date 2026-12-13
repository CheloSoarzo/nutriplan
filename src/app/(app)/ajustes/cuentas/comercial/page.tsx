import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import { currentUser, isAdmin } from "@/server/auth";
import { adminActor } from "@/server/admin-audit";
import { commercialConfig, commercialHistory, saveCommercialConfig } from "@/server/commercial";
import { aiCostEstimate, TIERS } from "@/core/commercial";
import { usdToClp } from "@/ai/pricing";

export const dynamic = "force-dynamic";

async function admin() {
  const u = await currentUser(await headers());
  if (!u || !isAdmin(u)) notFound();
  return u;
}

async function save(form: FormData) {
  "use server";
  const me = await admin();
  let parsed: unknown;
  try {
    parsed = JSON.parse(String(form.get("config") ?? ""));
  } catch {
    redirect("/ajustes/cuentas/comercial?error=json");
  }
  const r = await saveCommercialConfig(parsed, Number(form.get("base")), String(form.get("note") ?? ""), adminActor(me));
  revalidatePath("/ajustes/cuentas/comercial");
  redirect(r.ok ? `/ajustes/cuentas/comercial?ok=${r.version}` : `/ajustes/cuentas/comercial?error=${encodeURIComponent(r.problems.join(" "))}`);
}

// Modalidades comerciales (fase C4): configuración central y versionada. Precios PRELIMINARES: no activa cobros,
// no crea productos en Mercado Pago y no cambia suscripciones existentes (salesEnabled se rechaza si es true).
export default async function Comercial({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await admin();
  const sp = await searchParams;
  const [{ version, config }, history] = await Promise.all([commercialConfig(), commercialHistory()]);
  const rate = usdToClp();
  const scenarios = [
    ["Uso habitual", 0.0005, 60],
    ["Uso alto (conservador)", 0.0015, 150],
  ] as const;
  return (
    <div>
      <PageHeader title="Modalidades" subtitle={`Configuración v${version} · preliminar`} back="/ajustes/cuentas" />
      {sp.ok && <p className="rounded-2xl bg-accent/15 p-3 text-[14px]">Guardada la versión {sp.ok}.</p>}
      {sp.error && <p className="rounded-2xl bg-surface-2 p-3 text-[13px] text-danger">{sp.error === "json" ? "El texto no es JSON válido." : sp.error}</p>}
      <p className="rounded-2xl bg-surface-2 p-3 text-[13px]">Ventas: {config.salesEnabled ? "activas" : "desactivadas"}. Estos precios no se cobran ni se muestran como oferta hasta que se autorice la fase comercial.</p>
      <SectionTitle>Modalidades</SectionTitle>
      <Card className="divide-y divide-line p-0 text-[14px]" data-testid="modalidades">
        {TIERS.map((t) => (
          <div key={t} className="px-4 py-3">
            <p className="font-semibold">
              {config.tiers[t].label}: ${config.tiers[t].priceClpMonth.toLocaleString("es-CL")} / mes · hasta {config.tiers[t].maxMembers} {config.tiers[t].maxMembers === 1 ? "adulto" : "adultos"}
            </p>
            <p className="text-[12px] text-ink-3">
              Tope IA: ${config.tiers[t].aiClpPerUserMonth} por persona, ${config.tiers[t].aiClpPerGroupMonth} por grupo al mes · {config.tiers[t].features.length} funciones
            </p>
          </div>
        ))}
      </Card>
      <SectionTitle>Costo de IA estimado por modalidad</SectionTitle>
      <Card className="space-y-2 py-3 text-[13px]">
        {scenarios.map(([label, usd, n]) => (
          <div key={label}>
            <p className="font-semibold">
              {label}: {n} respuestas/persona/mes × USD {usd} (dólar ${rate})
            </p>
            <ul className="text-ink-2">
              {aiCostEstimate(config, { usdPerAnswer: usd, answersPerUserMonth: n, usdToClp: rate }).map((e) => (
                <li key={e.tier}>
                  {config.tiers[e.tier].label}: ~${e.clpMonth.toLocaleString("es-CL")}/mes (tope ${e.capClp.toLocaleString("es-CL")}) · margen antes de otros costos ~${e.marginClp.toLocaleString("es-CL")}
                </li>
              ))}
            </ul>
          </div>
        ))}
        <p className="text-[11px] text-ink-3">Estimación, no consumo medido. Tope del proyecto: USD {config.aiProjectUsdMonth}/mes (no se puede subir desde aquí). Las operaciones deterministas (minutas, compras, PDF) no usan IA.</p>
      </Card>
      <SectionTitle>Editar (crea una versión nueva)</SectionTitle>
      <form action={save} className="space-y-2">
        <input type="hidden" name="base" value={version} />
        <textarea name="config" defaultValue={JSON.stringify(config, null, 2)} rows={16} className="w-full rounded-xl border border-line bg-surface p-3 font-mono text-[12px]" spellCheck={false} />
        <input name="note" maxLength={200} placeholder="Motivo del cambio" className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-[14px]" />
        <button className="h-11 w-full rounded-xl bg-accent text-[14px] font-semibold text-accent-ink">Guardar versión nueva</button>
      </form>
      <SectionTitle>Historial</SectionTitle>
      <ul className="space-y-1 text-[13px] text-ink-2">
        {history.map((h) => (
          <li key={h.version}>
            v{h.version} · {new Date(h.createdAt).toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short", hourCycle: "h23", timeZone: "America/Santiago" })} · {h.createdBy ?? "—"} {h.note ? `· ${h.note}` : ""}
          </li>
        ))}
      </ul>
    </div>
  );
}

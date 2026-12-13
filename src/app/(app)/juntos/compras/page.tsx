"use client";

// Compras del grupo (fase C4): una sola lista consolidada de la minuta compartida (sin contar doble), con lo que
// ya hay en la despensa del grupo, precios ingresados por ustedes y presupuesto. Se registra quién cambió cada
// producto. Nunca se muestra un total exacto si faltan precios.
import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Trash2 } from "lucide-react";
import { Card, Chip, PageHeader, SectionTitle, cx } from "@/components/ui";
import { Choice, ErrorNote, Saved } from "@/components/real-life";
import { addHhShopping, deleteHhShopping, getHhShopping, HOUSEHOLD_CHANGED, patchHhShopping, putHhBudget, transferHhShopping, type HhShopItem, type HhShopping } from "@/components/household-client";

const clp = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;

export default function ComprasGrupoPage() {
  return (
    <Suspense>
      <ComprasGrupo />
    </Suspense>
  );
}

function ComprasGrupo() {
  const planParam = useSearchParams().get("plan") ?? undefined;
  const [data, setData] = useState<HhShopping | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [qty, setQty] = useState("");
  const [amount, setAmount] = useState("");
  const [period, setPeriod] = useState<"semanal" | "mensual">("semanal");

  const load = useCallback(async () => {
    const r = await getHhShopping(planParam);
    if (r.ok) setData(r);
    else setError(r.error);
  }, [planParam]);
  useEffect(() => {
    void load();
    window.addEventListener(HOUSEHOLD_CHANGED, load);
    return () => window.removeEventListener(HOUSEHOLD_CHANGED, load);
  }, [load]);

  const patch = async (i: HhShopItem, body: Record<string, unknown>) => {
    setError(null);
    const r = await patchHhShopping(i.id, { ...body, version: i.version });
    if (!r.ok) {
      setError(r.status === 409 ? "Otra persona cambió este producto. Actualizamos la lista." : r.error);
      void load();
    }
  };

  if (!data) return <main><PageHeader title="Compras del grupo" back="/juntos" />{error ? <ErrorNote>{error}</ErrorNote> : <p className="text-[14px] text-ink-3">Cargando…</p>}</main>;
  if (!data.plan)
    return (
      <main>
        <PageHeader title="Compras del grupo" back="/juntos" />
        <p className="rounded-2xl bg-surface-2 p-3 text-[14px]">
          Aún no hay una minuta del grupo. <Link href="/juntos/minuta" className="font-semibold text-accent-strong">Armen una</Link> y la lista se llena sola.
        </p>
      </main>
    );

  const items = data.items.filter((i) => !i.orphan || i.checked);
  const cats = [...new Set(items.map((i) => i.category))];
  const checked = items.filter((i) => i.checked && !i.transferred).length;
  const cost = data.cost;
  const plan = data.plan;

  return (
    <main>
      <PageHeader title="Compras del grupo" subtitle={`${plan.start} → ${plan.end}`} back="/juntos" right={<a href={`/api/household/plans/${plan.id}/pdf?formato=c`} target="_blank" rel="noopener" className="rounded-xl bg-surface-2 px-3 py-2 text-[13px] font-semibold">PDF</a>} />
      {!data.canEdit && <p className="rounded-2xl bg-surface-2 p-3 text-[13px]">Puedes ver la lista, pero quien administra el grupo no te dio permiso para editarla.</p>}
      {error && <ErrorNote>{error}</ErrorNote>}
      {msg && <Saved>{msg}</Saved>}

      {cost && (
        <Card className="mt-2 space-y-1 py-3" data-testid="costo-grupo">
          <p className="text-[14px]">
            <span className="font-semibold">{cost.complete ? "Costo estimado" : "Costo conocido"}: {clp(cost.knownClp)}</span>
            {!cost.complete && <span className="text-ink-3"> (faltan precios: el total no es exacto)</span>}
          </p>
          <p className="text-[12px] text-ink-3">
            Productos con precio: {cost.coveragePct} %{cost.withoutPrice.length ? ` · sin precio: ${cost.withoutPrice.slice(0, 5).join(", ")}${cost.withoutPrice.length > 5 ? "…" : ""}` : ""}
          </p>
          {cost.budget ? (
            <p className="text-[13px]">
              Presupuesto {cost.budget.period}: {clp(cost.budget.amountClp)} → para estos días {clp(cost.budget.forDaysClp)}.{" "}
              {cost.knownClp > cost.budget.forDaysClp ? <b>Ya lo superan con lo conocido.</b> : cost.complete ? "Alcanza." : "Con lo conocido, por ahora alcanza."}
            </p>
          ) : null}
          {data.canEdit && (
            <div className="flex items-end gap-2 pt-1">
              <label className="flex-1 text-[12px] text-ink-3">
                Presupuesto del grupo (CLP)
                <input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} placeholder={cost.budget ? String(cost.budget.amountClp) : "Ej.: 60000"} className="mt-1 h-11 w-full rounded-xl border border-line bg-surface px-3 text-[15px] text-ink" />
              </label>
              <Choice on={period === "semanal"} onClick={() => setPeriod("semanal")}>Semanal</Choice>
              <Choice on={period === "mensual"} onClick={() => setPeriod("mensual")}>Mensual</Choice>
            </div>
          )}
          {data.canEdit && amount && (
            <button
              className="h-11 w-full rounded-xl bg-accent text-[14px] font-semibold text-accent-ink"
              onClick={async () => {
                const r = await putHhBudget({ period, amountClp: Number(amount), version: cost.budget?.version ?? 0 });
                if (!r.ok) return setError(r.status === 409 ? "Otra persona cambió el presupuesto. Actualizamos." : r.error);
                setAmount("");
                setMsg("Presupuesto guardado.");
              }}
            >
              Guardar presupuesto
            </button>
          )}
        </Card>
      )}

      {cats.map((cat) => (
        <div key={cat}>
          <SectionTitle>{cat}</SectionTitle>
          <div className="space-y-1.5">
            {items
              .filter((i) => i.category === cat)
              .map((i) => (
                <Card key={i.id} className={cx("px-3 py-2", i.checked && "opacity-60")} data-testid="item-compra-grupo">
                  <div className="flex items-start gap-2">
                    <button
                      role="checkbox"
                      aria-checked={i.checked}
                      aria-label={`Marcar ${i.name}`}
                      disabled={!data.canEdit || i.transferred}
                      onClick={() => void patch(i, { checked: !i.checked })}
                      className={cx("mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg border-2", i.checked ? "border-accent bg-accent text-accent-ink" : "border-line")}
                    >
                      {i.checked ? "✓" : ""}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className={cx("text-[15px] font-semibold", i.checked && "line-through")}>{i.name}</p>
                      <p className="text-[12px] text-ink-3">
                        {i.qtyText ?? i.computedText ?? "Cantidad a tu criterio"}
                        {i.availableText ? ` · hay ${i.availableText} · falta ${i.missingText}` : ""}
                        {i.priceClp ? ` · ${clp(i.priceClp)}` : ""}
                      </p>
                      {i.updatedBy && <p className="text-[11px] text-ink-3">Último cambio: {i.updatedBy}</p>}
                    </div>
                    {i.transferred && <Chip>En despensa</Chip>}
                    {i.manual && data.canEdit && (
                      <button aria-label={`Quitar ${i.name}`} onClick={() => void deleteHhShopping(i.id)} className="grid size-11 place-items-center text-ink-3">
                        <Trash2 className="size-4" />
                      </button>
                    )}
                  </div>
                  {data.canEdit && !i.checked && <PriceField item={i} onSave={(p) => void patch(i, { priceClp: p })} />}
                </Card>
              ))}
          </div>
        </div>
      ))}

      {data.canEdit && (
        <>
          <SectionTitle>Agregar a la lista</SectionTitle>
          <Card className="flex gap-2 py-3">
            <input data-testid="compra-grupo-nombre" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Ej.: detergente" className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-[15px]" />
            <input value={qty} onChange={(e) => setQty(e.target.value)} maxLength={40} placeholder="Cantidad" className="h-11 w-24 rounded-xl border border-line bg-surface px-3 text-[15px]" />
            <button
              disabled={!name.trim()}
              onClick={async () => {
                const r = await addHhShopping(plan.id, name, qty || undefined);
                if (!r.ok) return setError(r.error);
                setName("");
                setQty("");
              }}
              className="h-11 rounded-xl bg-accent px-3 text-[14px] font-semibold text-accent-ink disabled:opacity-40"
            >
              Agregar
            </button>
          </Card>
          {checked > 0 && (
            <button
              data-testid="pasar-despensa-grupo"
              onClick={async () => {
                const r = await transferHhShopping(plan.id);
                if (!r.ok) return setError(r.error);
                setMsg(`${r.transferred} ${r.transferred === 1 ? "producto pasó" : "productos pasaron"} a la despensa del grupo.`);
              }}
              className="mt-3 h-12 w-full rounded-xl bg-accent text-[15px] font-semibold text-accent-ink"
            >
              Pasar lo comprado a la despensa del grupo ({checked})
            </button>
          )}
        </>
      )}
      <p className="mt-3 px-1 text-[12px] text-ink-3">Las cantidades son la suma de todas las porciones del grupo; no muestran cuánto come cada persona.</p>
    </main>
  );
}

function PriceField({ item, onSave }: { item: HhShopItem; onSave: (p: number | null) => void }) {
  const [v, setV] = useState(item.priceClp ? String(item.priceClp) : "");
  return (
    <div className="mt-1 flex items-center gap-2 pl-9">
      <input inputMode="numeric" aria-label={`Precio de ${item.name}`} value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, ""))} placeholder="Precio $" className="h-11 w-28 rounded-xl border border-line bg-surface px-3 text-[14px]" />
      {v !== (item.priceClp ? String(item.priceClp) : "") && (
        <button onClick={() => onSave(v ? Number(v) : null)} className="h-11 px-2 text-[13px] font-semibold text-accent-strong">
          Guardar
        </button>
      )}
    </div>
  );
}

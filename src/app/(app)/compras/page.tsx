"use client";

import { useToday } from "@/components/use-today";
import { useCallback, useEffect, useState } from "react";
import { Check, Home, Loader2, Plus, Trash2 } from "lucide-react";
import { Card, Chip, PageHeader, SectionTitle, cx } from "@/components/ui";
import { usePrototype } from "@/components/prototype-provider";
import { TARGETS, buildDay, weekOf } from "@/mocks/plan";
import { shoppingList } from "@/lib/shopping";
import { shortDate } from "@/lib/format";
import { addShopping, deleteShopping, getShopping, patchShopping, PLANS_CHANGED, type PlanSummary, type ShoppingItem } from "@/components/plan-client";
import { clp, PANTRY_CHANGED, transferPurchases } from "@/components/real-life-client";
import type { BudgetCheck, CostEstimate } from "@/core/budget";
import Link from "next/link";
import { SHOP_CATEGORIES } from "@/core/plan-shopping";

// Pantalla 7 — Lista de supermercado. Con minuta guardada (fase C2) la lista vive en la cuenta: se marca, se edita
// y se agregan cosas, y se recalcula cuando cambia la minuta sin borrar en silencio lo que la persona hizo.
export default function Compras() {
  const { plansReady } = usePrototype();
  const [data, setData] = useState<{ plan: PlanSummary | null; items: ShoppingItem[]; cost?: CostEstimate & { check: BudgetCheck } } | null>(null);
  const load = useCallback(async () => {
    const r = await getShopping();
    setData(r.ok ? { plan: r.plan, items: r.items, cost: r.cost } : { plan: null, items: [] });
  }, []);
  useEffect(() => {
    void load();
    const on = () => void load();
    window.addEventListener(PLANS_CHANGED, on);
    window.addEventListener(PANTRY_CHANGED, on);
    return () => {
      window.removeEventListener(PLANS_CHANGED, on);
      window.removeEventListener(PANTRY_CHANGED, on);
    };
  }, [load]);
  if (!data || !plansReady) return <main className="p-5 text-[14px] text-ink-3">Cargando…</main>;
  return data.plan ? <SavedList plan={data.plan} items={data.items} cost={data.cost} reload={load} setItems={(items) => setData({ ...data, items })} /> : <DemoList />;
}

function SavedList({ plan, items, cost, reload, setItems }: { plan: PlanSummary; items: ShoppingItem[]; cost?: CostEstimate & { check: BudgetCheck }; reload: () => Promise<void>; setItems: (i: ShoppingItem[]) => void }) {
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [qty, setQty] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editQty, setEditQty] = useState("");
  const [editBuy, setEditBuy] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [moved, setMoved] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const replace = (it: ShoppingItem) => setItems(items.map((x) => (x.id === it.id ? it : x)));
  const patch = async (it: ShoppingItem, body: { checked?: boolean; atHome?: boolean; qtyText?: string | null; buyText?: string | null; priceClp?: number | null }) => {
    setBusy(it.id);
    setError(null);
    const r = await patchShopping(it.id, { version: it.version, ...body });
    setBusy(null);
    if (!r.ok) {
      setError(r.status === 409 ? "Este ítem cambió en otro dispositivo; actualizamos la lista." : r.error);
      if (r.status === 409) {
        const again = await getShopping(plan.id);
        if (again.ok) setItems(again.items);
      }
      return;
    }
    replace(r.item);
  };
  const add = async () => {
    if (!name.trim()) return;
    setBusy("nuevo");
    const r = await addShopping(plan.id, name, qty);
    setBusy(null);
    if (!r.ok) return setError(r.error);
    setItems([...items, r.item]);
    setName("");
    setQty("");
  };
  const buy = items.filter((i) => !i.atHome);
  const home = items.filter((i) => i.atHome);
  const pending = buy.filter((i) => !i.checked).length;
  const cats = [...SHOP_CATEGORIES].filter((c) => buy.some((i) => i.category === c));
  const toMove = items.filter((i) => i.checked && !i.transferred && !i.atHome);
  const transfer = async () => {
    const r = await transferPurchases(plan.id);
    if (!r.ok) return setError(r.error);
    setMoved(r.moved.length ? `Pasamos a tu despensa: ${r.moved.join(", ")}. Lo comprado no se da por consumido.` : "No había compras nuevas para pasar.");
    await reload();
  };

  return (
    <main>
      <PageHeader title="Compras" subtitle={`Tu minuta del ${shortDate(plan.start)} al ${shortDate(plan.end)}`} back="/plan" />
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone="accent">{pending} por comprar</Chip>
        <Link href="/despensa" className="text-[13px] font-semibold text-accent-strong">
          Despensa
        </Link>
        <a href={`/api/plans/${plan.id}/pdf?formato=c&qr=0`} target="_blank" rel="noopener" className="text-[13px] font-semibold text-accent-strong">
          PDF para imprimir
        </a>
      </div>
      {cost && cost.check.status !== "sin_presupuesto" ? (
        <p className="mt-3 rounded-2xl bg-surface-2 p-3 text-[13px] text-ink-2" data-testid="costo-compra">{cost.check.text}</p>
      ) : cost && cost.priced > 0 ? (
        <p className="mt-3 rounded-2xl bg-surface-2 p-3 text-[13px] text-ink-2" data-testid="costo-compra">
          {cost.complete ? `Con tus precios, la compra suma ${clp(cost.knownClp)}.` : `Con tus precios, ${cost.priced} de ${cost.total} productos suman ${clp(cost.knownClp)}. Faltan precios: no hay total exacto.`}
        </p>
      ) : null}
      {toMove.length > 0 && (
        <button onClick={transfer} data-testid="pasar-despensa" className="mt-3 h-11 w-full rounded-xl border border-accent bg-accent/10 text-[14px] font-semibold">
          Pasar {toMove.length} {toMove.length === 1 ? "compra" : "compras"} a mi despensa
        </button>
      )}
      {moved && <p className="mt-2 rounded-2xl bg-accent/15 p-3 text-[13px]" role="status">{moved}</p>}
      {error && (
        <p className="mt-3 rounded-2xl bg-surface-2 p-3 text-[13px] text-danger" role="alert">
          {error}
        </p>
      )}
      {cats.map((c) => (
        <section key={c}>
          <SectionTitle>{c}</SectionTitle>
          <Card className="divide-y divide-line p-0">
            {buy
              .filter((i) => i.category === c)
              .map((i) => (
                <div key={i.id} className="px-4 py-2.5" data-testid="item-compra">
                  <div className="flex items-center gap-3">
                    <button onClick={() => patch(i, { checked: !i.checked })} aria-label={`${i.checked ? "Desmarcar" : "Marcar"} ${i.name}`} aria-pressed={i.checked} className={cx("grid size-7 shrink-0 place-items-center rounded-full border-2", i.checked ? "border-transparent bg-accent text-accent-ink" : "border-line")}>
                      {busy === i.id ? <Loader2 className="size-3.5 animate-spin" /> : i.checked && <Check className="size-4 stroke-[3]" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className={cx("text-[15px]", i.checked && "text-ink-3 line-through")}>{i.name}</p>
                      <p className="text-[12px] text-ink-3">
                        {i.orphan ? "Ya no está en tu minuta" : i.manual ? "Agregado por ti" : i.estimated ? "Peso crudo estimado (±20 %)" : ""}
                        {i.availableText ? `${i.orphan || i.manual || i.estimated ? " · " : ""}Tienes ${i.availableText} · falta ${i.missingText}` : ""}
                        {i.transferred ? " · en tu despensa" : ""}
                      </p>
                      {(i.buyText || i.priceClp) && (
                        <p className="text-[12px] text-ink-2">
                          {i.buyText ? `Compras: ${i.buyText}` : ""}
                          {i.buyText && i.priceClp ? " · " : ""}
                          {i.priceClp ? clp(i.priceClp) : ""}
                        </p>
                      )}
                    </div>
                    <button onClick={() => (setEditing(i.id), setEditQty(i.qtyText ?? ""), setEditBuy(i.buyText ?? ""), setEditPrice(i.priceClp ? String(i.priceClp) : ""))} className="tabular shrink-0 text-right text-[13px] text-ink-2 underline decoration-dotted">
                      {i.qtyText ?? i.computedText ?? "cantidad"}
                    </button>
                  </div>
                  {editing === i.id && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <input value={editQty} onChange={(e) => setEditQty(e.target.value)} placeholder={i.computedText ?? "p. ej. 1 kg"} maxLength={40} className="h-10 min-w-0 flex-1 rounded-lg bg-surface-2 px-2 text-[14px]" aria-label={`Cantidad de ${i.name}`} />
                      <input value={editBuy} onChange={(e) => setEditBuy(e.target.value)} placeholder="Voy a comprar (p. ej. bolsa 1 kg)" maxLength={40} className="h-10 min-w-0 basis-full rounded-lg bg-surface-2 px-2 text-[14px]" aria-label={`Qué vas a comprar de ${i.name}`} />
                      <input value={editPrice} onChange={(e) => setEditPrice(e.target.value)} inputMode="numeric" placeholder="Precio $" className="h-10 w-28 rounded-lg bg-surface-2 px-2 text-[14px]" aria-label={`Precio de ${i.name}`} />
                      <button
                        onClick={() => {
                          const n = Number(editPrice.replace(/\D/g, ""));
                          void patch(i, { qtyText: editQty.trim() || null, buyText: editBuy.trim() || null, priceClp: n > 0 ? n : null });
                          setEditing(null);
                        }}
                        className="h-10 rounded-lg bg-accent px-3 text-[13px] font-semibold text-accent-ink"
                      >
                        Guardar
                      </button>
                      <button onClick={() => (void patch(i, { atHome: true }), setEditing(null))} className="flex h-10 items-center gap-1 rounded-lg border border-line px-3 text-[13px]">
                        <Home className="size-3.5" /> Ya lo tengo
                      </button>
                      {(i.manual || i.orphan) && (
                        <button
                          onClick={async () => {
                            const r = await deleteShopping(i.id);
                            if (r.ok) setItems(items.filter((x) => x.id !== i.id));
                          }}
                          aria-label={`Quitar ${i.name}`}
                          className="grid size-10 place-items-center rounded-lg text-ink-3"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
          </Card>
        </section>
      ))}
      {home.length > 0 && (
        <>
          <SectionTitle>Ya lo tienes en casa</SectionTitle>
          <Card className="divide-y divide-line p-0">
            {home.map((i) => (
              <div key={i.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-[14px] text-ink-2">
                {i.name}
                <button onClick={() => patch(i, { atHome: false })} className="text-[13px] font-semibold text-accent-strong">
                  Necesito comprar
                </button>
              </div>
            ))}
          </Card>
        </>
      )}
      <SectionTitle>Agregar a la lista</SectionTitle>
      <div className="flex gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Qué" maxLength={80} aria-label="Qué agregar" className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-[14px]" />
        <input value={qty} onChange={(e) => setQty(e.target.value)} placeholder="Cuánto" maxLength={40} aria-label="Cuánto" className="h-11 w-24 rounded-xl border border-line bg-surface px-3 text-[14px]" />
        <button onClick={add} disabled={!name.trim() || busy === "nuevo"} aria-label="Agregar" className="grid size-11 place-items-center rounded-xl bg-accent text-accent-ink disabled:opacity-40">
          <Plus className="size-5" />
        </button>
      </div>
      <p className="mt-4 px-1 text-[12px] text-ink-3">
        Cantidades por persona para toda la minuta, en peso comestible. Arroz, legumbres, fideos y carnes aparecen en crudo, estimado con datos USDA desde la cantidad cocida: el rendimiento real varía (±20 % aprox.). El peso comercial (con hueso, cáscara o envase) es distinto: anota qué compras. No sugerimos envases, marcas ni precios.
      </p>
    </main>
  );
}

// Sin minuta guardada: lista calculada desde la minuta de ejemplo de lo que queda de la semana (como antes).
function DemoList() {
  const TODAY = useToday();
  const WEEK_DATES = weekOf(TODAY);
  const { trainings, mealOverrides, targets, rules, planBlocked } = usePrototype();
  const dates = WEEK_DATES.filter((d) => d >= TODAY);
  const items = planBlocked ? [] : shoppingList(dates.map((d) => buildDay(d, trainings, mealOverrides, targets ?? TARGETS, rules)));
  const key = `e4f-compras-${WEEK_DATES[0]}`;
  const [done, setDone] = useState<Set<string>>(new Set());
  useEffect(() => {
    try {
      setDone(new Set(JSON.parse(localStorage.getItem(key) ?? "[]")));
    } catch {}
  }, [key]);
  const aisles = [...new Set(items.map((s) => s.aisle))];
  const pending = items.filter((s) => !done.has(s.id)).length;

  const toggle = (id: string) =>
    setDone((d) => {
      const n = new Set(d);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      try {
        localStorage.setItem(key, JSON.stringify([...n]));
      } catch {}
      return n;
    });

  return (
    <main>
      <PageHeader title="Compras" subtitle={`Del ${shortDate(dates[0] ?? TODAY)} al ${shortDate(WEEK_DATES[6])}`} back="/plan" />
      <div className="flex items-center gap-2">
        <Chip tone="accent">{pending} por comprar</Chip>
      </div>

      {aisles.map((a) => (
        <section key={a}>
          <SectionTitle>{a}</SectionTitle>
          <Card className="divide-y divide-line p-0">
            {items
              .filter((s) => s.aisle === a)
              .map((s) => {
                const isDone = done.has(s.id);
                return (
                  <button key={s.id} onClick={() => toggle(s.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                    <span className={cx("grid size-6 shrink-0 place-items-center rounded-full border-2", isDone ? "border-transparent bg-accent text-accent-ink" : "border-line")}>{isDone && <Check className="size-3.5 stroke-[3]" />}</span>
                    <span className={cx("flex-1 text-[15px]", isDone && "text-ink-3 line-through")}>{s.name}</span>
                    <span className="tabular text-[13px] text-ink-3">{s.qty}</span>
                  </button>
                );
              })}
          </Card>
        </section>
      ))}
      <p className="mt-4 px-1 text-[12px] text-ink-3">
        Lista de la minuta de ejemplo de lo que queda de la semana (legumbres, arroz y fideos en crudo). Genera tu minuta en Plan para tener una lista guardada en tu cuenta.
      </p>
    </main>
  );
}

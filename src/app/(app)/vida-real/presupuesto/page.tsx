"use client";

// «Ando corto de plata» (C3): presupuesto en CLP, precios que la persona ingresa (nunca inventados) y una minuta
// más económica con vista previa. Las alergias y restricciones no se sacrifican por precio.
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import { ChangeSheet, Choice, ErrorNote, Saved, usePlanWeek } from "@/components/real-life";
import { FoodSearchField } from "@/components/food-search-field";
import { addPrice, clp, deletePrice, getPrices, putBudget, type BudgetView, type PriceView } from "@/components/real-life-client";
import { getShopping } from "@/components/plan-client";
import type { FoodCardView } from "@/components/diary-client";
import type { BudgetCheck } from "@/core/budget";

const PERIODS = [
  ["diario", "Por día"],
  ["semanal", "Por semana"],
  ["mensual", "Por mes"],
] as const;
const COST_LABEL = { bajo: "bajo", medio: "medio", alto: "alto" } as const;

export default function Presupuesto() {
  const { today, days, planId, version } = usePlanWeek(7);
  const [budget, setBudget] = useState<BudgetView>(null);
  const [prices, setPrices] = useState<PriceView[]>([]);
  const [period, setPeriod] = useState<"diario" | "semanal" | "mensual">("semanal");
  const [amount, setAmount] = useState("");
  const [check, setCheck] = useState<BudgetCheck | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [food, setFood] = useState<FoodCardView | null>(null);
  const [price, setPrice] = useState("");
  const [grams, setGrams] = useState("");
  const [label, setLabel] = useState("");
  const [store, setStore] = useState("");
  const [regen, setRegen] = useState(false);

  // Solo aplica la última carga: una respuesta vieja (p. ej. la inicial, antes de guardar el presupuesto) no pisa la nueva.
  const seq = useRef(0);
  const load = useCallback(async () => {
    const n = ++seq.current;
    const r = await getPrices();
    if (n !== seq.current) return;
    if (r.ok) {
      setBudget(r.budget);
      setPrices(r.prices);
      if (r.budget) {
        setPeriod(r.budget.period);
        setAmount(String(r.budget.amountClp));
      }
    }
    const s = await getShopping();
    if (n !== seq.current) return;
    if (s.ok) setCheck(s.cost?.check ?? null);
  }, []);
  useEffect(() => void load(), [load]);

  const saveBudget = async () => {
    setError(null);
    const n = Number(amount.replace(/\D/g, ""));
    const r = await putBudget({ period, amountClp: n || null, version: budget?.version });
    if (!r.ok) return setError(r.error);
    setMsg("Presupuesto guardado.");
    void load();
  };
  const savePrice = async () => {
    setError(null);
    const r = await addPrice({ foodId: food?.id, priceClp: Number(price.replace(/\D/g, "")), grams: grams ? Number(grams) : null, unitLabel: label || null, store: store || null });
    if (!r.ok) return setError(r.error);
    setFood(null);
    setPrice("");
    setGrams("");
    setLabel("");
    setMsg("Precio guardado.");
    void load();
  };

  const costs = (days ?? []).flatMap((d) => d.meals.map((m) => m.cost)).filter((c): c is "bajo" | "medio" | "alto" => !!c);
  const count = (k: string) => costs.filter((c) => c === k).length;

  return (
    <div>
      <PageHeader title="Ando corto de plata" back="/vida-real" />
      <SectionTitle>Tu presupuesto para comida</SectionTitle>
      <Card className="space-y-3 py-3">
        <div className="grid grid-cols-3 gap-2">
          {PERIODS.map(([id, l]) => (
            <Choice key={id} on={period === id} onClick={() => setPeriod(id)}>
              {l}
            </Choice>
          ))}
        </div>
        <label className="block text-[13px] text-ink-3">
          Monto en pesos
          <input data-testid="monto-presupuesto" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Ej.: 40000" className="mt-1 h-11 w-full rounded-xl border border-line bg-surface px-3 text-[15px] text-ink" />
        </label>
        <button onClick={saveBudget} className="h-11 w-full rounded-xl bg-accent text-[14px] font-semibold text-accent-ink">
          Guardar presupuesto
        </button>
      </Card>

      {check && check.status !== "sin_presupuesto" && <p className="mt-3 rounded-2xl bg-surface-2 p-3 text-[14px] text-ink-2" data-testid="estado-presupuesto">{check.text}</p>}
      {costs.length > 0 && (
        <p className="mt-2 px-1 text-[13px] text-ink-3">
          Costo relativo de tus próximas comidas (estimación por tipo de plato, no precios): {count("bajo")} de costo {COST_LABEL.bajo}, {count("medio")} {COST_LABEL.medio}, {count("alto")} {COST_LABEL.alto}.
        </p>
      )}
      {planId && version && (
        <button onClick={() => setRegen(true)} className="mt-3 h-12 w-full rounded-2xl border border-accent bg-accent/10 text-[15px] font-semibold" data-testid="minuta-economica">
          Hacer mi minuta más económica
        </button>
      )}
      {!planId && days && <p className="mt-3 text-[14px] text-ink-2">Aún no tienes minuta. <Link href="/plan/generar" className="font-semibold text-accent-strong">Crear una económica</Link></p>}

      <SectionTitle>Tus precios</SectionTitle>
      <p className="mb-2 px-1 text-[12px] text-ink-3">Solo usamos los precios que tú ingresas: no inventamos ni sacamos precios de supermercados.</p>
      <Card className="space-y-2 py-3">
        <FoodSearchField label="Alimento" value={food} onPick={setFood} testId="precio-alimento" />
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-[13px] text-ink-3">
            Precio ($)
            <input data-testid="precio-monto" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-line bg-surface px-3 text-[15px] text-ink" />
          </label>
          <label className="block text-[13px] text-ink-3">
            Contenido (g o ml)
            <input data-testid="precio-gramos" inputMode="numeric" value={grams} onChange={(e) => setGrams(e.target.value)} placeholder="Ej.: 1000" className="mt-1 h-11 w-full rounded-xl border border-line bg-surface px-3 text-[15px] text-ink" />
          </label>
          <label className="block text-[13px] text-ink-3">
            Envase (opcional)
            <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="bolsa 1 kg" className="mt-1 h-11 w-full rounded-xl border border-line bg-surface px-3 text-[15px] text-ink" />
          </label>
          <label className="block text-[13px] text-ink-3">
            Tienda (opcional)
            <input value={store} onChange={(e) => setStore(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-line bg-surface px-3 text-[15px] text-ink" />
          </label>
        </div>
        <button disabled={!food || !price} onClick={savePrice} className="h-11 w-full rounded-xl bg-surface-2 text-[14px] font-semibold disabled:opacity-40">
          Guardar precio
        </button>
      </Card>
      {prices.length > 0 && (
        <div className="mt-2 space-y-1">
          {prices.map((p) => (
            <div key={p.id} className="flex min-h-11 items-center gap-2 rounded-xl bg-surface px-3 text-[14px]">
              <span className="min-w-0 flex-1 truncate">
                {p.name} · {clp(p.priceClp)}
                {p.grams ? ` / ${p.grams} g` : p.unitLabel ? ` / ${p.unitLabel}` : ""}
                <span className="text-ink-3"> · {p.observedOn}{p.store ? ` · ${p.store}` : ""}</span>
              </span>
              <button aria-label={`Quitar precio de ${p.name}`} onClick={() => void deletePrice(p.id).then(load)} className="grid size-11 place-items-center text-ink-3">
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
        </div>
      )}
      {msg && <Saved>{msg}</Saved>}
      {error && <ErrorNote>{error}</ErrorNote>}
      {regen && planId && version && (
        <ChangeSheet
          planId={planId}
          version={version}
          label="Minuta más económica"
          body={{ op: "regenerate", from: today, budget: "bajo", usePantry: true, reuse: true }}
          onClose={() => setRegen(false)}
          onDone={() => {
            setRegen(false);
            setMsg("Tu minuta quedó más económica desde hoy. Las comidas ya registradas y las bloqueadas no cambiaron.");
            void load();
          }}
        >
          <p className="mt-1 text-[13px] text-ink-3">Priorizamos legumbres, cocina en casa, lo que ya tienes y recetas que comparten ingredientes. Tus alergias y restricciones se mantienen.</p>
        </ChangeSheet>
      )}
    </div>
  );
}

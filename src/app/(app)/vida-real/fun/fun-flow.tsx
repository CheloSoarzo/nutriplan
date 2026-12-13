"use client";

import { useEffect, useState } from "react";
import { PartyPopper } from "lucide-react";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import { ChangeSheet, Choice, ErrorNote, MealPicker, Saved, usePlanWeek, type MealPick } from "@/components/real-life";
import { searchFoods, type FoodCardView } from "@/components/diary-client";

type Dish = { id: string; name: string; moments: string[] };
const SLOT_MOMENT: Record<string, string> = { post: "colacion", durante: "colacion" };

export function FunFlow({ dishes }: { dishes: Dish[] }) {
  const { days, error } = usePlanWeek(14);
  const [dish, setDish] = useState<Dish | "propio" | null>(null);
  const [meal, setMeal] = useState<MealPick | null>(null);
  const [name, setName] = useState("");
  const [q, setQ] = useState("");
  const [found, setFound] = useState<FoodCardView[]>([]);
  const [food, setFood] = useState<FoodCardView | null>(null);
  const [grams, setGrams] = useState(200);
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (dish !== "propio" || q.trim().length < 2) return setFound([]);
    const t = setTimeout(() => void searchFoods(q.trim()).then((r) => r.ok && setFound(r.data.foods.filter((f) => f.usable !== false).slice(0, 6))), 250);
    return () => clearTimeout(t);
  }, [q, dish]);

  const slotOk = (p: MealPick) => {
    if (!dish || dish === "propio") return true;
    const d = days?.find((x) => x.date === p.date)?.meals.find((m) => m.idx === p.idx);
    const moment = d ? (SLOT_MOMENT[d.slot] ?? d.slot) : null;
    return !moment || dish.moments.includes(moment);
  };
  const ready = meal && (dish === "propio" ? name.trim() && food && grams > 0 : !!dish);

  return (
    <main>
      <PageHeader title="Momento FUN" back="/vida-real" />
      <Card className="flex items-start gap-3 py-3">
        <PartyPopper className="mt-0.5 size-5 shrink-0 text-accent-strong" />
        <p className="text-[14px] leading-snug text-ink-2">
          Elige algo que disfrutes y en qué comida va. Es parte de tu alimentación, no un premio ni una falta: no hace falta compensarlo ni saltarse comidas. Tus alergias y restricciones médicas se mantienen.
        </p>
      </Card>

      <SectionTitle>¿Qué te gustaría?</SectionTitle>
      <div className="grid grid-cols-2 gap-2">
        {dishes.map((d) => (
          <Choice key={d.id} on={dish !== "propio" && dish?.id === d.id} onClick={() => { setDish(d); setMeal(null); }} testId={`fun-${d.id}`}>
            {d.name}
          </Choice>
        ))}
        <Choice on={dish === "propio"} onClick={() => setDish("propio")} testId="fun-propio">
          Otro plato
        </Choice>
      </div>

      {dish === "propio" && (
        <Card className="mt-3 space-y-2 py-3">
          <label className="block text-[13px] text-ink-3">
            Nombre
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Ej.: Lasaña de la abuela" className="mt-1 h-11 w-full rounded-xl border border-line bg-surface px-3 text-[15px] text-ink" />
          </label>
          <label className="block text-[13px] text-ink-3">
            ¿A qué se parece en el catálogo? (para estimar)
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar: lasaña, pizza, kuchen…" className="mt-1 h-11 w-full rounded-xl border border-line bg-surface px-3 text-[15px] text-ink" />
          </label>
          <div className="grid grid-cols-1 gap-1">
            {found.map((f) => (
              <Choice key={f.id} on={food?.id === f.id} onClick={() => setFood(f)}>
                {f.name}
              </Choice>
            ))}
          </div>
          <label className="block text-[13px] text-ink-3">
            Cantidad aproximada (g)
            <input type="number" inputMode="numeric" min={20} max={1500} value={grams} onChange={(e) => setGrams(Number(e.target.value))} className="mt-1 h-11 w-32 rounded-xl border border-line bg-surface px-3 text-[15px] text-ink" />
          </label>
        </Card>
      )}

      {dish && (
        <>
          <SectionTitle>¿En qué comida?</SectionTitle>
          {error && <ErrorNote>{error}</ErrorNote>}
          <MealPicker days={days} selected={meal ? [meal.ref] : []} onToggle={(p) => setMeal(meal?.ref === p.ref ? null : p)} filter={slotOk} />
          <button disabled={!ready} onClick={() => setConfirm(true)} className="mt-4 h-12 w-full rounded-2xl bg-accent text-[15px] font-semibold text-accent-ink disabled:opacity-40">
            Revisar el día
          </button>
        </>
      )}
      {done && <Saved>¡Listo! Tu Momento FUN quedó en tu minuta. Disfrútalo.</Saved>}
      {confirm && meal && dish && (
        <ChangeSheet
          planId={meal.planId}
          version={meal.version}
          label="Momento FUN"
          confirmLabel="Agregar a mi minuta"
          body={
            dish === "propio"
              ? { op: "fun", date: meal.date, idx: meal.idx, custom: { name: name.trim(), items: [{ foodId: food!.id, grams: Math.round(grams) }] } }
              : { op: "fun", date: meal.date, idx: meal.idx, recipeId: dish.id }
          }
          onClose={() => setConfirm(false)}
          onDone={() => {
            setConfirm(false);
            setMeal(null);
            setDone(true);
          }}
        >
          <p className="mt-1 text-[13px] text-ink-3">Si el día queda sobre tu referencia, es solo información: el resto de tus comidas sigue igual.</p>
        </ChangeSheet>
      )}
    </main>
  );
}

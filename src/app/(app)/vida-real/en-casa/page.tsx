"use client";

// «Tengo comida en casa» / «Cocina con lo que tienes» (C3): recetas compatibles ordenadas por cuánto usan tu
// despensa, facilidad y cercanía nutricional. Lo vencido nunca se propone; estar en la despensa no lo hace seguro.
import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import { ChangeSheet, Choice, ErrorNote, MealPicker, Saved, usePlanWeek, type MealPick } from "@/components/real-life";
import { kitchen, type KitchenOption } from "@/components/real-life-client";
import { addShopping } from "@/components/plan-client";
import { formatNumber } from "@/core/nutrition";

const MOMENTS = [
  ["", "Cualquiera"],
  ["desayuno", "Desayuno"],
  ["almuerzo", "Almuerzo"],
  ["once", "Once"],
  ["cena", "Cena"],
  ["colacion", "Colación"],
] as const;
const TIMES = [null, 10, 20, 30] as const;

type Res = { pantryCount: number; expired: string[]; options: KitchenOption[]; note: string };

export default function EnCasa() {
  const { days } = usePlanWeek(7);
  const [moment, setMoment] = useState("");
  const [time, setTime] = useState<number | null>(null);
  const [meal, setMeal] = useState<MealPick | null>(null);
  const [res, setRes] = useState<Res | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [swap, setSwap] = useState<KitchenOption | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  // «¿Qué podemos cocinar con lo que tenemos?» (C4): con ?grupo=1 se usa la despensa compartida.
  const [group, setGroup] = useState<boolean | null>(null);
  useEffect(() => setGroup(new URLSearchParams(window.location.search).get("grupo") === "1"), []);

  useEffect(() => {
    if (group === null) return;
    let alive = true;
    setRes(null);
    setError(null);
    void kitchen({ moment: moment || undefined, maxActive: time, ...(group ? { grupo: true } : { ref: meal?.ref }) }).then((r) => {
      if (!alive) return;
      if (r.ok) setRes(r);
      else setError(r.error);
    });
    return () => {
      alive = false;
    };
  }, [moment, time, meal?.ref, group]);

  const addMissing = async (o: KitchenOption) => {
    const plan = meal?.planId ?? days?.[0]?.planId;
    if (!plan) return setError("Para agregar a compras necesitas una minuta activa.");
    for (const m of o.missing) {
      const r = await addShopping(plan, m.name, `${Math.round(m.grams)} g (para ${o.title})`);
      if (!r.ok) return setError(r.error);
    }
    setMsg(`Agregamos ${o.missing.length} ${o.missing.length === 1 ? "ingrediente" : "ingredientes"} a tu lista de compras.`);
  };

  return (
    <main>
      <PageHeader title={group ? "¿Qué podemos cocinar?" : "Cocina con lo que tienes"} back={group ? "/juntos/despensa" : "/vida-real"} />
      {group && <p className="mb-2 rounded-2xl bg-surface-2 p-3 text-[13px]" data-testid="cocina-grupo">Con la despensa compartida del grupo. Solo aparecen recetas compatibles con todas las personas que autorizaron su perfil.</p>}
      <div className="flex flex-wrap gap-2">
        {MOMENTS.map(([id, l]) => (
          <Choice key={id} on={moment === id} onClick={() => setMoment(id)}>
            {l}
          </Choice>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {TIMES.map((t) => (
          <Choice key={String(t)} on={time === t} onClick={() => setTime(t)}>
            {t == null ? "Sin apuro" : `≤ ${t} min`}
          </Choice>
        ))}
      </div>
      {!group && <details className="mt-3 rounded-2xl bg-surface-2 p-3 text-[14px]">
        <summary className="min-h-11 cursor-pointer font-semibold leading-[44px]">Reemplazar una comida de mi minuta (opcional)</summary>
        <div className="mt-2">
          <MealPicker days={days} selected={meal ? [meal.ref] : []} onToggle={(p) => setMeal(meal?.ref === p.ref ? null : p)} />
        </div>
      </details>}

      {error && <ErrorNote>{error}</ErrorNote>}
      {!res && !error && <p className="mt-4 flex items-center gap-2 text-[14px] text-ink-3"><Loader2 className="size-4 animate-spin" /> Revisando tu despensa…</p>}
      {res && res.pantryCount === 0 && (
        <p className="mt-4 rounded-2xl bg-surface-2 p-3 text-[14px] text-ink-2">
          Tu despensa está vacía. <Link href="/despensa" className="font-semibold text-accent-strong">Agrega lo que tienes</Link> y te mostramos qué cocinar.
        </p>
      )}
      {res && res.expired.length > 0 && <p className="mt-3 px-1 text-[13px] text-danger">No consideramos lo vencido: {res.expired.join(", ")}.</p>}
      {res && res.options.length > 0 && (
        <>
          <SectionTitle>Puedes preparar</SectionTitle>
          <div className="space-y-2">
            {res.options.map((o) => (
              <Card key={o.recipeId} className="py-3" data-testid="opcion-cocina">
                <p className="text-[15px] font-semibold">{o.title}</p>
                <p className="text-[13px] text-ink-3">
                  Tienes {Math.round(o.coverage * 100)} % · {o.activeMinutes} min activos ({o.minutes} en total) · {o.difficulty === "facil" ? "fácil" : "media"} · {formatNumber(o.totals.kcal)} kcal · P {formatNumber(o.totals.protein)} g
                </p>
                {o.have.length > 0 && <p className="mt-1 text-[13px]">Tienes: {o.have.map((h) => h.name).join(", ")}</p>}
                {o.missing.length > 0 && <p className="mt-0.5 text-[13px] text-ink-2">Te falta: {o.missing.map((m) => `${m.name} (${Math.round(m.grams)} g)`).join(", ")}</p>}
                {o.notes.map((n) => (
                  <p key={n} className="mt-0.5 text-[12px] text-ink-3">{n}</p>
                ))}
                <div className="mt-2 flex gap-2">
                  {meal && (
                    <button onClick={() => setSwap(o)} className="h-11 flex-1 rounded-xl bg-accent text-[13px] font-semibold text-accent-ink">
                      Usar en {meal.label.toLowerCase()}
                    </button>
                  )}
                  {!group && o.missing.length > 0 && (
                    <button onClick={() => void addMissing(o)} className="h-11 flex-1 rounded-xl bg-surface-2 text-[13px] font-semibold">
                      Agregar lo que falta
                    </button>
                  )}
                </div>
              </Card>
            ))}
          </div>
          <p className="mt-3 px-1 text-[12px] text-ink-3">{res.note}</p>
        </>
      )}
      {res && res.pantryCount > 0 && res.options.length === 0 && <p className="mt-4 text-[14px] text-ink-2">No encontramos recetas compatibles con lo que tienes y tus filtros. Prueba con otro momento o más tiempo.</p>}
      {msg && <Saved>{msg}</Saved>}
      {swap && meal && (
        <ChangeSheet
          planId={meal.planId}
          version={meal.version}
          label={`Cocinar ${swap.title}`}
          body={{ op: "swap_meal", date: meal.date, idx: meal.idx, recipeId: swap.recipeId }}
          onClose={() => setSwap(null)}
          onDone={() => {
            setSwap(null);
            setMeal(null);
            setMsg("Listo: tu minuta usa lo que tienes. La despensa no se descuenta sola: márcalo como usado cuando cocines.");
          }}
        />
      )}
    </main>
  );
}

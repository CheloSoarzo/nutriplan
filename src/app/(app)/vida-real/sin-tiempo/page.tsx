"use client";

// «No tengo tiempo» (C3): la persona elige cuánto tiempo tiene y qué comidas cambiar; el motor propone recetas que
// caben (minutos activos, transportables si hay que llevar) y muestra el efecto antes de guardar. Solo cambian las
// comidas elegidas; lo ya registrado en el diario no se toca.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import { ChangeSheet, Choice, ErrorNote, MealPicker, Saved, usePlanWeek, type MealPick } from "@/components/real-life";
import { deltaText, mealOptions, type MealOption } from "@/components/plan-client";
import { formatNumber } from "@/core/nutrition";

const OPTIONS = [
  { id: "nada", label: "No quiero cocinar", maxActive: 5, portable: false },
  { id: "5", label: "5 min", maxActive: 5, portable: false },
  { id: "10", label: "10 min", maxActive: 10, portable: false },
  { id: "15", label: "15 min", maxActive: 15, portable: false },
  { id: "30", label: "30 min", maxActive: 30, portable: false },
  { id: "llevar", label: "Necesito llevar comida", maxActive: 20, portable: true },
] as const;

export default function SinTiempo() {
  const router = useRouter();
  const { days, error } = usePlanWeek(7);
  const [opt, setOpt] = useState<(typeof OPTIONS)[number]>(OPTIONS[2]);
  const [picked, setPicked] = useState<MealPick[]>([]);
  const [alts, setAlts] = useState<Record<string, MealOption[] | "cargando" | string>>({});
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState(false);

  const key = picked.map((p) => p.ref).join(",") + opt.id;
  useEffect(() => {
    let alive = true;
    setChoice({});
    for (const p of picked) {
      setAlts((a) => ({ ...a, [p.ref]: "cargando" }));
      void mealOptions(p.ref, false, { maxActive: opt.maxActive, portable: opt.portable }).then((r) => {
        if (!alive) return;
        setAlts((a) => ({ ...a, [p.ref]: r.ok ? r.meals.slice(0, 4) : r.error }));
        if (r.ok && r.meals[0]) setChoice((c) => ({ ...c, [p.ref]: r.meals[0].recipeId }));
      });
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const toggle = (p: MealPick) => setPicked((x) => (x.some((y) => y.ref === p.ref) ? x.filter((y) => y.ref !== p.ref) : x.length >= 6 ? x : [...x, p]));
  const swaps = picked.filter((p) => choice[p.ref]).map((p) => ({ date: p.date, idx: p.idx, recipeId: choice[p.ref] }));
  const plan = picked[0];

  return (
    <main>
      <PageHeader title="No tengo tiempo" back="/vida-real" />
      <SectionTitle>¿Cuánto tiempo tienes?</SectionTitle>
      <div className="grid grid-cols-3 gap-2">
        {OPTIONS.map((o) => (
          <Choice key={o.id} on={o.id === opt.id} onClick={() => setOpt(o)} testId={`tiempo-${o.id}`}>
            {o.label}
          </Choice>
        ))}
      </div>
      <p className="mt-2 px-1 text-[12px] text-ink-3">Contamos minutos activos (lo que estás en la cocina). Se usan tu equipamiento, restricciones y gustos.</p>

      <SectionTitle>¿Qué comidas cambiamos?</SectionTitle>
      {error && <ErrorNote>{error}</ErrorNote>}
      <MealPicker days={days} multiple selected={picked.map((p) => p.ref)} onToggle={toggle} filter={(p) => !picked.length || p.planId === picked[0].planId} />

      {picked.length > 0 && (
        <>
          <SectionTitle>Opciones</SectionTitle>
          <div className="space-y-3">
            {picked.map((p) => {
              const a = alts[p.ref];
              return (
                <Card key={p.ref} className="py-3">
                  <p className="text-[13px] text-ink-3">
                    {p.label} · ahora: {p.title} ({formatNumber(p.kcal)} kcal)
                  </p>
                  {a === "cargando" || a === undefined ? (
                    <p className="mt-2 flex items-center gap-2 text-[14px] text-ink-3"><Loader2 className="size-4 animate-spin" /> Buscando…</p>
                  ) : typeof a === "string" ? (
                    <p className="mt-2 text-[14px] text-danger">{a}</p>
                  ) : a.length === 0 ? (
                    <p className="mt-2 text-[14px] text-ink-2">No encontramos recetas compatibles con ese tiempo para esta comida. Prueba con más minutos o deja esta comida como está.</p>
                  ) : (
                    <div className="mt-2 grid gap-1.5">
                      {a.map((o) => (
                        <Choice key={o.recipeId} on={choice[p.ref] === o.recipeId} onClick={() => setChoice((c) => ({ ...c, [p.ref]: o.recipeId }))}>
                          <span className="block">{o.title}</span>
                          <span className="block text-[12px] font-normal text-ink-3">
                            {o.activeMinutes} min activos · {formatNumber(o.meal.totals.kcal)} kcal · {deltaText(o.delta)}
                          </span>
                        </Choice>
                      ))}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
          <button
            disabled={!swaps.length}
            onClick={() => setConfirming(true)}
            className="mt-4 h-12 w-full rounded-2xl bg-accent text-[15px] font-semibold text-accent-ink disabled:opacity-40"
          >
            Ver efecto en mi minuta
          </button>
        </>
      )}
      {done && <Saved>Listo: tu minuta quedó actualizada.</Saved>}
      {confirming && plan && (
        <ChangeSheet
          planId={plan.planId}
          version={plan.version}
          label="Cambiar por opciones rápidas"
          body={{ op: "swap_meals", swaps }}
          onClose={() => setConfirming(false)}
          onDone={() => {
            setConfirming(false);
            setPicked([]);
            setDone(true);
            router.refresh();
          }}
        />
      )}
    </main>
  );
}

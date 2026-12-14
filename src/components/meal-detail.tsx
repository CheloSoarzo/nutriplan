"use client";

import { useToday } from "@/components/use-today";
import Link from "next/link";
import { useState } from "react";
import { Check, ChefHat, Clock, Lightbulb, PartyPopper, RefreshCw } from "lucide-react";
import { useDay, usePrototype } from "@/components/prototype-provider";
import { Button, Card, Chip, MacroInline, PageHeader, SectionTitle, cx } from "@/components/ui";
import { formatNumber, roundMacros } from "@/core/nutrition";
import { itemMacros, mealMacros } from "@/lib/meals";
import { foodName, unitOf } from "@/lib/format";
import { recipeFor } from "@/mocks/recipes";
import { PlanMealLog } from "@/components/diary-ui";
import { PlanMealEditor } from "@/components/plan-meal-editor";
import { useSearchParams } from "next/navigation";

// Detalle de una comida: ingredientes con porciones y preparación paso a paso. Fase D: el mismo componente se usa en
// el panel lateral del calendario semanal (escritorio), con las mismas operaciones, confirmaciones y versiones.
export function MealDetail({ refId: ref, embedded = false, onSaved }: { refId: string; embedded?: boolean; onSaved?: (ref: string) => void }) {
  const TODAY = useToday();
  // Comida de minuta guardada: pl-<minuta>-v<versión>-<fecha>-<índice>.
  const date = ref.startsWith("pl-") ? (/-(\d{4}-\d{2}-\d{2})-\d+$/.exec(ref)?.[1] ?? TODAY) : ref.slice(0, 10);
  const params = useSearchParams();
  const saved = !embedded && params.get("guardado") === "1";
  // Desde el asistente: abre «Otro plato» y, si la persona nombró algo («pollo»), deja lista la vista previa.
  const swapWant = !embedded ? params.get("cambiar") : null;
  const day = useDay(date);
  const { setMealOverride } = usePrototype();
  const { plansReady } = usePrototype();
  const meal = day.meals.find((m) => m.id === ref);
  const [done, setDone] = useState<number[]>([]);
  const back = date === TODAY ? "/hoy" : `/plan?dia=${date}`;

  if (!meal && ref.startsWith("pl-") && !plansReady) return <div className="p-5 text-[14px] text-ink-3">Cargando tu minuta…</div>;
  if (!meal) {
    return (
      <div>
        {!embedded && <PageHeader title="Comida no encontrada" back={back} />}
        <Card className="text-[14px] text-ink-3">
          {ref.startsWith("pl-")
            ? "Esta versión de la comida ya no es la vigente (la minuta cambió). Vuelve al plan para ver la actual."
            : "El día cambió de tipo y esta comida ya no está en la minuta. Vuelve al plan para ver la nueva."}
        </Card>
      </div>
    );
  }

  const m = mealMacros(meal);
  const pm = meal.persisted;
  const recipe = pm
    ? pm.instructions.length
      ? { minutes: pm.minutes ?? 0, difficulty: pm.difficulty === "media" ? "Media" : "Fácil", steps: pm.instructions, tip: undefined as string | undefined }
      : null
    : recipeFor(meal);

  return (
    <div>
      {embedded ? (
        <p className="mb-1 px-1 text-caption text-ink-3">{`${pm?.label ?? meal.slot} · ${day.weekday} · ${meal.time}${pm ? ` · minuta v${pm.version}` : ""}`}</p>
      ) : (
        <PageHeader title={pm?.label ?? meal.slot} subtitle={`${day.weekday} · ${meal.time}${pm ? ` · minuta v${pm.version}` : ""}`} back={back} />
      )}
      {saved && (
        <p className="mb-3 rounded-2xl bg-accent/10 p-3 text-[14px] font-semibold text-accent-strong" role="status" data-testid="cambio-guardado">
          Cambio guardado en tu minuta.
        </p>
      )}
      <h2 className="mb-3 px-1 text-[20px] font-semibold leading-snug">{meal.title}</h2>

      {meal.free ? (
        <Card className="flex items-start gap-3">
          <PartyPopper className="mt-0.5 size-5 text-accent-strong" />
          <p className="text-[15px] leading-snug">
            Es tu comida libre: disfrútala sin contar. El resto de la semana ya está pensado para que calce.
          </p>
        </Card>
      ) : (
        <>
          <Card>
            <div className="flex items-end justify-between">
              <div>
                <p className="tabular text-[30px] font-semibold leading-none">
                  {formatNumber(m.kcal)} <span className="text-[14px] font-normal text-ink-3">kcal</span>
                </p>
                <div className="mt-2">
                  <MacroInline m={m} />
                </div>
              </div>
              {recipe && (
                <div className="text-right text-[13px] text-ink-2">
                  <p className="inline-flex items-center gap-1">
                    <Clock className="size-3.5" /> {recipe.minutes} min
                  </p>
                  <p className="text-ink-3">{recipe.difficulty}</p>
                </div>
              )}
            </div>
            {meal.prep && (
              <Chip className="mt-3">
                <ChefHat className="size-3.5" /> {meal.prep}
              </Chip>
            )}
          </Card>

          <SectionTitle>Ingredientes</SectionTitle>
          <Card className="divide-y divide-line p-0">
            {meal.items.map((it, k) => {
              const im = roundMacros(itemMacros(it));
              return (
                <div key={`${it.foodId}-${k}`} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-[15px]">{foodName(it.foodId)}</p>
                    {(it.measure || it.state) && (
                      <p className="text-[12px] text-ink-3">
                        {[it.measure ? `≈ ${it.measure}` : null, it.state === "cocido" ? "peso cocido" : it.state === "crudo" ? "peso comestible crudo" : null].filter(Boolean).join(" · ")}
                      </p>
                    )}
                    <MacroInline m={im} />
                  </div>
                  <div className="shrink-0 whitespace-nowrap text-right">
                    <p className="tabular text-[15px] font-semibold">
                      {it.grams} {unitOf(it.foodId)}
                    </p>
                    <p className="tabular text-[12px] text-ink-3">{formatNumber(im.kcal)} kcal</p>
                  </div>
                </div>
              );
            })}
          </Card>
          {meal.note && <p className="mt-2 rounded-2xl bg-surface-2 p-3 text-[13px] text-ink-2">{meal.note}</p>}

          {recipe && (
            <>
              <SectionTitle>Preparación</SectionTitle>
              <Card className="divide-y divide-line p-0">
                {recipe.steps.map((s, i) => {
                  const isDone = done.includes(i);
                  return (
                    <button
                      key={i}
                      onClick={() => setDone((d) => (isDone ? d.filter((x) => x !== i) : [...d, i]))}
                      className="flex w-full items-start gap-3 px-4 py-3.5 text-left"
                    >
                      <span
                        className={cx(
                          "tabular grid size-7 shrink-0 place-items-center rounded-full text-[13px] font-semibold",
                          isDone ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink-2",
                        )}
                      >
                        {isDone ? <Check className="size-4" /> : i + 1}
                      </span>
                      <span className={cx("flex-1 text-[15px] leading-snug", isDone && "text-ink-3 line-through")}>{s}</span>
                    </button>
                  );
                })}
              </Card>
              {recipe.tip && (
                <p className="mt-2 flex gap-2 rounded-2xl bg-surface-2 p-3 text-[13px] text-ink-2">
                  <Lightbulb className="mt-0.5 size-4 shrink-0 text-carbs" /> {recipe.tip}
                </p>
              )}
            </>
          )}
        </>
      )}

      {pm && <PlanMealEditor meal={meal} date={date} onSaved={onSaved} swap={swapWant} />}

      <div className="mt-5 grid gap-2">
        {!meal.free && <PlanMealLog mealId={meal.id} planSlot={meal.slot} date={date} today={TODAY} items={pm ? meal.items : undefined} />}
        {!pm && (
        <Link
          href={`/asistente?q=${encodeURIComponent(`Cámbiame ${meal.slot.toLowerCase()}: ${meal.title}`)}`}
          className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-line bg-surface text-[15px] font-semibold"
        >
          <RefreshCw className="size-4" /> Cambiar por otra
        </Link>
        )}
        {meal.swapped && (
          <button onClick={() => setMealOverride(meal.id, null)} className="h-12 rounded-2xl text-[15px] font-semibold text-ink-2">
            Volver a la comida original
          </button>
        )}
      </div>
    </div>
  );
}


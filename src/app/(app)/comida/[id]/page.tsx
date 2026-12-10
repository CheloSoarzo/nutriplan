"use client";

import Link from "next/link";
import { useState } from "react";
import { useParams } from "next/navigation";
import { Check, ChefHat, Clock, Lightbulb, PartyPopper, RefreshCw } from "lucide-react";
import { useDay, usePrototype } from "@/components/prototype-provider";
import { Button, Card, Chip, DemoBadge, MacroInline, PageHeader, SectionTitle, cx } from "@/components/ui";
import { formatNumber, roundMacros } from "@/core/nutrition";
import { itemMacros, mealMacros } from "@/lib/meals";
import { foodName, unitOf } from "@/lib/format";
import { RECIPES } from "@/mocks/recipes";
import { TODAY } from "@/mocks/plan";

// Detalle de una comida: ingredientes con porciones y preparación paso a paso.
export default function Comida() {
  const { id } = useParams<{ id: string }>();
  const date = decodeURIComponent(id).slice(0, 10);
  const day = useDay(date);
  const { setMealOverride } = usePrototype();
  const meal = day.meals.find((m) => m.id === decodeURIComponent(id));
  const [done, setDone] = useState<number[]>([]);
  const [logged, setLogged] = useState(false);
  const back = date === TODAY ? "/hoy" : `/plan?dia=${date}`;

  if (!meal) {
    return (
      <main>
        <PageHeader title="Comida no encontrada" back={back} />
        <Card className="text-[14px] text-ink-3">El día cambió de tipo y esta comida ya no está en la minuta. Vuelve al plan para ver la nueva.</Card>
      </main>
    );
  }

  const m = mealMacros(meal);
  const recipe = RECIPES[meal.title];

  return (
    <main>
      <PageHeader title={meal.slot} subtitle={`${day.weekday} · ${meal.time}`} back={back} right={<DemoBadge />} />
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
            {meal.items.map((it) => {
              const im = roundMacros(itemMacros(it));
              return (
                <div key={it.foodId} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-[15px]">{foodName(it.foodId)}</p>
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

      <div className="mt-5 grid gap-2">
        {date === TODAY && meal.status !== "registrada" && !meal.free && (
          <Button onClick={() => setLogged(true)} disabled={logged}>
            {logged ? (
              <>
                <Check className="size-4" /> Registrada (simulado)
              </>
            ) : (
              "Me la comí tal cual"
            )}
          </Button>
        )}
        <Link
          href={`/asistente?q=${encodeURIComponent(`Cámbiame ${meal.slot.toLowerCase()}: ${meal.title}`)}`}
          className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-line bg-surface text-[15px] font-semibold"
        >
          <RefreshCw className="size-4" /> Cambiar por otra
        </Link>
        {meal.swapped && (
          <button onClick={() => setMealOverride(meal.id, null)} className="h-12 rounded-2xl text-[15px] font-semibold text-ink-2">
            Volver a la comida original
          </button>
        )}
      </div>
    </main>
  );
}

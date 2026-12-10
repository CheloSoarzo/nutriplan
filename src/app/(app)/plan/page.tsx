"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { usePrototype } from "@/components/prototype-provider";
import { AddTraining } from "@/components/add-training";
import { ChefHat, Dumbbell, Moon, PartyPopper, Plus, RefreshCw, ShoppingCart } from "lucide-react";
import { Card, Chip, DemoBadge, MacroInline, PageHeader, Segmented, cx } from "@/components/ui";
import { DAY_TYPE_LABEL, formatNumber } from "@/core/nutrition";
import { dayPlanned, mealMacros } from "@/lib/meals";
import { TODAY, WEEK_DATES, buildDay } from "@/mocks/plan";
import { foodName } from "@/lib/format";

// Pantalla 5 — Minuta semanal
export default function Plan() {
  return (
    <Suspense>
      <Minuta />
    </Suspense>
  );
}

function Minuta() {
  const dia = useSearchParams().get("dia");
  const { trainings } = usePrototype();
  const [adding, setAdding] = useState(false);
  const week = WEEK_DATES.map((d) => buildDay(d, trainings));
  const day = week.find((d) => d.date === dia) ?? week.find((d) => d.date === TODAY)!;
  const planned = dayPlanned(day);

  return (
    <main>
      <PageHeader title="Plan" subtitle="Semana del 7 al 13 de diciembre" right={<DemoBadge />} />
      <Segmented
        active="/plan"
        items={[
          { href: "/plan", label: "Minuta" },
          { href: "/plan/calendario", label: "Calendario" },
        ]}
      />

      <div className="mt-3 grid grid-cols-2 gap-2">
        <Link href="/compras" className="flex items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-3 text-[14px] font-semibold">
          <ShoppingCart className="size-4" /> Lista de compras
        </Link>
        <Link href="/meal-prep" className="flex items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-3 text-[14px] font-semibold">
          <ChefHat className="size-4" /> Meal prep
        </Link>
      </div>

      <div className="no-scrollbar -mx-5 mt-4 flex gap-2 overflow-x-auto px-5">
        {week.map((d) => {
          const active = d.date === day.date;
          return (
            <Link
              key={d.date}
              href={`/plan?dia=${d.date}`}
              className={cx(
                "flex w-[60px] shrink-0 flex-col items-center rounded-2xl border py-2.5",
                active ? "border-transparent bg-ink text-bg" : "border-line bg-surface",
              )}
            >
              <span className={cx("text-[11px] font-medium", active ? "opacity-70" : "text-ink-3")}>{d.short}</span>
              <span className="tabular text-[18px] font-semibold">{Number(d.date.slice(8))}</span>
              {d.type === "descanso" ? <Moon className="mt-1 size-3 opacity-50" /> : <Dumbbell className="mt-1 size-3 text-accent-strong" />}
              {d.date === TODAY && <span className={cx("mt-0.5 text-[9px] font-semibold", active ? "" : "text-accent-strong")}>HOY</span>}
            </Link>
          );
        })}
      </div>

      <Card className="mt-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[13px] text-ink-3">{day.weekday}</p>
            <p className="text-[18px] font-semibold">Día de {DAY_TYPE_LABEL[day.type].toLowerCase()}</p>
            {day.trainings.map((t) => (
              <p key={t.id} className="text-[13px] text-ink-2">
                {t.sport} · {t.time} · {t.durationMin} min
              </p>
            ))}
            {day.trainings.length === 0 && <p className="text-[13px] text-ink-3">Sin entrenamiento</p>}
          </div>
          <div className="text-right">
            <p className="tabular text-[24px] font-semibold">{formatNumber(day.target.kcal)}</p>
            <p className="text-[12px] text-ink-3">kcal objetivo</p>
          </div>
        </div>
        <p className="tabular mt-3 text-[12px] text-ink-3">
          Minuta: {formatNumber(planned.kcal)} kcal · P {planned.protein} · C {planned.carbs} · G {planned.fat} g
        </p>
      </Card>

      {adding ? (
        <div className="mt-3">
          <AddTraining key={day.date} date={day.date} onClose={() => setAdding(false)} />
        </div>
      ) : (
        <button
          onClick={() => setAdding(true)}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line py-3 text-[14px] font-semibold text-ink-2"
        >
          <Plus className="size-4" /> Agregar entrenamiento a este día
        </button>
      )}

      <div className="mt-3 space-y-2">
        {day.meals.map((m) => {
          const mm = mealMacros(m);
          return (
            <Card key={m.id} className={cx(m.free && "border-dashed")}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[12px] text-ink-3">
                    {m.slot} · {m.time}
                  </p>
                  <Link href={`/comida/${m.id}`} className="text-[16px] font-semibold leading-snug underline-offset-4 hover:underline">
                    {m.title}
                  </Link>
                </div>
                <p className="tabular shrink-0 text-[16px] font-semibold">
                  {formatNumber(mm.kcal)} <span className="text-[11px] font-normal text-ink-3">kcal</span>
                </p>
              </div>
              {!m.free && (
                <ul className="mt-2 space-y-0.5 text-[13px] text-ink-2">
                  {m.items.map((it) => (
                    <li key={it.foodId} className="flex justify-between">
                      <span>{foodName(it.foodId)}</span>
                      <span className="tabular text-ink-3">{it.grams} {it.foodId === "leche" || it.foodId === "bebida_isotonica" ? "ml" : "g"}</span>
                    </li>
                  ))}
                </ul>
              )}
              {m.note && <p className="mt-2 rounded-xl bg-surface-2 p-2 text-[12px] text-ink-2">{m.note}</p>}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {!m.free && <MacroInline m={mm} />}
                {m.free && (
                  <Chip tone="accent">
                    <PartyPopper className="size-3.5" /> Comida libre: disfrútala, sin contar
                  </Chip>
                )}
                {m.prep && (
                  <Chip>
                    <ChefHat className="size-3.5" /> Meal prep
                  </Chip>
                )}
                {!m.free && (
                  <Link href={`/comida/${m.id}`} className="inline-flex items-center gap-1 text-[13px] font-semibold text-ink-2">
                    <ChefHat className="size-3.5" /> Preparación
                  </Link>
                )}
                <Link
                  href={`/asistente?q=${encodeURIComponent(`Cámbiame ${m.slot.toLowerCase()}: ${m.title}`)}`}
                  className="ml-auto inline-flex items-center gap-1 text-[13px] font-semibold text-accent-strong"
                >
                  <RefreshCw className="size-3.5" /> Cambiar
                </Link>
              </div>
            </Card>
          );
        })}
      </div>
    </main>
  );
}

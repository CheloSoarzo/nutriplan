"use client";

import { useToday } from "@/components/use-today";
import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { usePrototype } from "@/components/prototype-provider";
import { AddTraining } from "@/components/add-training";
import { ChefHat, Dumbbell, Moon, Plus, ShoppingCart } from "lucide-react";
import { Card, PageHeader, Segmented, cx } from "@/components/ui";
import { ProfileNotice } from "@/components/profile-notice";
import { MealCard } from "@/components/meal-card";
import { FuelSteps } from "@/components/fuel-steps";
import { fuelPlan } from "@/core/sport-fuel";
import { DAY_TYPE_LABEL, formatNumber } from "@/core/nutrition";
import { dayPlanned } from "@/lib/meals";
import { TARGETS, buildDay, weekOf } from "@/mocks/plan";
import { PlanBlockedCard } from "@/components/diary-ui";
import { shortDate } from "@/lib/format";
import { currentWeight } from "@/lib/body-now";

// Pantalla 5 — Minuta semanal
export default function Plan() {
  return (
    <Suspense>
      <Minuta />
    </Suspense>
  );
}

function Minuta() {
  const TODAY = useToday();
  const dia = useSearchParams().get("dia");
  const { trainings, bodyEvals, measurements, body, mealOverrides, targets, rules, planBlocked } = usePrototype();
  const weight = currentWeight(body, bodyEvals, measurements) ?? 70;
  const [adding, setAdding] = useState(false);
  const selected = dia && /^\d{4}-\d{2}-\d{2}$/.test(dia) ? dia : TODAY;
  const week = weekOf(selected).map((d) => buildDay(d, trainings, mealOverrides, targets ?? TARGETS, rules));
  const day = week.find((d) => d.date === selected)!;
  const planned = dayPlanned(day);

  return (
    <main>
      <PageHeader title="Plan" subtitle={`Semana del ${shortDate(week[0].date)} al ${shortDate(week[6].date)}`} />
      <Segmented
        active="/plan"
        items={[
          { href: "/plan", label: "Minuta" },
          { href: "/plan/calendario", label: "Calendario" },
        ]}
      />
      {planBlocked ? (
        // Sin plan automático por una situación de salud: no se muestra ninguna minuta ni objetivo de ejemplo.
        <PlanBlockedCard />
      ) : (
      <>
      <ProfileNotice extra={day.notices} />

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
              aria-label={`${d.weekday} ${Number(d.date.slice(8))}, día de ${DAY_TYPE_LABEL[d.type].toLowerCase()}`}
              aria-current={active ? "date" : undefined}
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
        <div className="tabular mt-3 grid grid-cols-4 gap-1 rounded-2xl bg-surface-2 p-2 text-center text-[12px]">
          {([
            ["kcal", planned.kcal, day.target.kcal],
            ["Proteína", planned.protein, day.target.protein],
            ["Carbos", planned.carbs, day.target.carbs],
            ["Grasas", planned.fat, day.target.fat],
          ] as const).map(([l, v, t]) => (
            <div key={l}>
              <p className="text-ink-3">{l}</p>
              <p className="font-semibold">{formatNumber(v)}</p>
              <p className="text-[11px] text-ink-3">de {formatNumber(t)}</p>
            </div>
          ))}
        </div>
        {day.trainings.map((t) => (
          <FuelSteps key={t.id} steps={fuelPlan(t, day.trainings, weight).steps} className="mt-3 border-t border-line pt-3" />
        ))}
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
        {day.meals.map((m) => (
          <MealCard key={m.id} meal={m} showSwap />
        ))}
      </div>
      </>
      )}
    </main>
  );
}

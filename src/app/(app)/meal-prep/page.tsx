"use client";

import { useState } from "react";
import { Check, Snowflake, Timer } from "lucide-react";
import { Card, DemoBadge, PageHeader, SectionTitle, cx } from "@/components/ui";
import { MEAL_PREP } from "@/mocks/demo";

// Pantalla 8 — Meal prep
export default function MealPrep() {
  const [done, setDone] = useState<string[]>([]);
  const progress = Math.round((done.length / MEAL_PREP.tasks.length) * 100);

  return (
    <main>
      <PageHeader title="Meal prep" subtitle={MEAL_PREP.day} back="/plan" right={<DemoBadge />} />

      <Card>
        <div className="grid grid-cols-3 divide-x divide-line text-center">
          <div>
            <p className="tabular text-[24px] font-semibold">{MEAL_PREP.totalMin}</p>
            <p className="text-[12px] text-ink-3">minutos</p>
          </div>
          <div>
            <p className="tabular text-[24px] font-semibold">{MEAL_PREP.portions}</p>
            <p className="text-[12px] text-ink-3">porciones</p>
          </div>
          <div>
            <p className="tabular text-[24px] font-semibold">{progress}%</p>
            <p className="text-[12px] text-ink-3">avance</p>
          </div>
        </div>
        <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-surface-2">
          <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${progress}%` }} />
        </div>
      </Card>

      <SectionTitle>Qué vas a dejar listo</SectionTitle>
      <div className="space-y-2">
        {MEAL_PREP.produces.map((p) => (
          <Card key={p.name} className="py-3">
            <div className="flex items-center justify-between">
              <p className="text-[15px] font-semibold">{p.name}</p>
              <p className="tabular text-[14px] text-ink-2">{p.portions} porciones</p>
            </div>
            <p className="mt-1 flex items-center gap-1.5 text-[12px] text-ink-3">
              <Snowflake className="size-3.5" /> {p.keeps}
            </p>
          </Card>
        ))}
      </div>

      <SectionTitle>Paso a paso</SectionTitle>
      <Card className="divide-y divide-line p-0">
        {MEAL_PREP.tasks.map((t, i) => {
          const isDone = done.includes(t.id);
          return (
            <button
              key={t.id}
              onClick={() => setDone((d) => (isDone ? d.filter((x) => x !== t.id) : [...d, t.id]))}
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
              <span className="flex-1">
                <span className={cx("block text-[15px]", isDone && "text-ink-3 line-through")}>{t.step}</span>
                {t.parallel && <span className="block text-[12px] text-ink-3">{t.parallel}</span>}
              </span>
              <span className="tabular flex items-center gap-1 text-[12px] text-ink-3">
                <Timer className="size-3.5" />
                {t.minutes}′
              </span>
            </button>
          );
        })}
      </Card>
      <p className="mt-4 px-1 text-[12px] text-ink-3">
        Los tiempos de conservación son referenciales de demostración; en la versión real vienen de una tabla con fuente revisada.
      </p>
    </main>
  );
}

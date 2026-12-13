"use client";

import { useToday } from "@/components/use-today";
import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { Card, Chip, PageHeader, SectionTitle, cx } from "@/components/ui";
import { usePrototype } from "@/components/prototype-provider";
import { TARGETS, buildDay, weekOf } from "@/mocks/plan";
import { shoppingList } from "@/lib/shopping";
import { shortDate } from "@/lib/format";

// Pantalla 7 — Lista de supermercado calculada desde tu minuta de lo que queda de la semana.
export default function Compras() {
  const TODAY = useToday();
  const WEEK_DATES = weekOf(TODAY);
  const { trainings, mealOverrides, targets, rules, planBlocked } = usePrototype();
  const dates = WEEK_DATES.filter((d) => d >= TODAY);
  // Sin plan automático (situación de salud) no hay minuta de la que sacar compras.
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
                    <span
                      className={cx(
                        "grid size-6 shrink-0 place-items-center rounded-full border-2",
                        isDone ? "border-transparent bg-accent text-accent-ink" : "border-line",
                      )}
                    >
                      {isDone && <Check className="size-3.5 stroke-[3]" />}
                    </span>
                    <span className={cx("flex-1 text-[15px]", isDone && "text-ink-3 line-through")}>{s.name}</span>
                    <span className="tabular text-[13px] text-ink-3">{s.qty}</span>
                  </button>
                );
              })}
          </Card>
        </section>
      ))}
      <p className="mt-4 px-1 text-[12px] text-ink-3">
        Cantidades aproximadas para lo que queda de la semana según tu minuta (legumbres, arroz y fideos en crudo). Revisa lo que ya tienes en casa.
      </p>
    </main>
  );
}

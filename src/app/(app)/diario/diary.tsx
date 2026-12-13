"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useToday } from "@/components/use-today";
import { useDay, usePrototype } from "@/components/prototype-provider";
import { useDaySummary } from "@/components/diary-client";
import { DayBalanceCard, MealsBySlot, PlanBlockedCard, WaterCard } from "@/components/diary-ui";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import { addDays, isIsoDate } from "@/core/dates";
import { formatNumber } from "@/core/nutrition";
import { mealMacros } from "@/lib/meals";
import { weekdayDate } from "@/lib/format";

export function Diary() {
  const today = useToday();
  const params = useSearchParams();
  const router = useRouter();
  const asked = params.get("fecha");
  const date = isIsoDate(asked) && asked <= today ? asked : today;
  const { day, error, loading } = useDaySummary(date);
  const { planBlocked } = usePrototype();
  const plan = useDay(date);
  const [actionError, setActionError] = useState<string | null>(null);
  const go = (d: string) => router.replace(d === today ? "/diario" : `/diario?fecha=${d}`);
  const loggedPlan = new Set(day?.meals.map((m) => m.plannedMealId).filter(Boolean));
  const pendingPlan = plan.meals.filter((m) => !m.free && !loggedPlan.has(m.id));

  return (
    <main>
      <PageHeader title="Diario" subtitle="Lo que registraste, calculado por eat4fun" back="/hoy" />
      <div className="flex items-center justify-between gap-2">
        <button onClick={() => go(addDays(date, -1))} aria-label="Día anterior" className="grid size-11 place-items-center rounded-full bg-surface-2">
          <ChevronLeft className="size-5" />
        </button>
        <label className="flex-1 text-center">
          <span className="block text-[15px] font-semibold" data-testid="fecha-diario">
            {date === today ? "Hoy · " : ""}
            {weekdayDate(date)}
          </span>
          <input type="date" value={date} max={today} onChange={(e) => e.target.value && go(e.target.value)} aria-label="Elegir fecha" className="mt-1 h-9 rounded-lg bg-surface-2 px-2 text-[13px]" />
        </label>
        <button onClick={() => go(addDays(date, 1))} disabled={date >= today} aria-label="Día siguiente" className="grid size-11 place-items-center rounded-full bg-surface-2 disabled:opacity-30">
          <ChevronRight className="size-5" />
        </button>
      </div>

      {planBlocked && <PlanBlockedCard />}
      <DayBalanceCard day={day} loading={loading} error={error} />
      {actionError && (
        <p className="mt-2 rounded-xl bg-surface-2 p-3 text-[13px] text-danger" role="alert">
          {actionError}
        </p>
      )}

      <SectionTitle
        action={
          <Link href={`/registro?fecha=${date}`} className="-my-3 inline-flex h-11 items-center gap-1 px-1 text-[13px] font-semibold text-accent-strong">
            <Plus className="size-3.5" /> Registrar
          </Link>
        }
      >
        Comidas registradas
      </SectionTitle>
      {day && <MealsBySlot day={day} onError={setActionError} />}

      {!planBlocked && pendingPlan.length > 0 && (
        <>
          <SectionTitle>Planificadas sin registrar</SectionTitle>
          <p className="-mt-1 mb-2 px-1 text-[12px] text-ink-3">Del plan: no cuentan hasta que las registres.</p>
          <div className="space-y-2">
            {pendingPlan.map((m) => (
              <Link key={m.id} href={`/comida/${m.id}`} className="block">
                <Card className="flex items-center justify-between border-dashed py-3">
                  <div>
                    <p className="text-[12px] text-ink-3">{m.slot} · planificada</p>
                    <p className="text-[14px] font-semibold">{m.title}</p>
                  </div>
                  <span className="tabular text-[13px] text-ink-3">{formatNumber(mealMacros(m).kcal)} kcal</span>
                </Card>
              </Link>
            ))}
          </div>
        </>
      )}

      <SectionTitle>Hidratación</SectionTitle>
      <WaterCard day={day} />
    </main>
  );
}

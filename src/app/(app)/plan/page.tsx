"use client";

import { useToday } from "@/components/use-today";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { usePrototype } from "@/components/prototype-provider";
import { AddTraining } from "@/components/add-training";
import { ChefHat, ChevronLeft, ChevronRight, Download, Dumbbell, History, Lock, Moon, Plus, ShoppingCart, Sparkles, Users } from "lucide-react";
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
import { addDays } from "@/core/dates";
import { currentWeight } from "@/lib/body-now";
import { getPlan, toPlanDay } from "@/components/plan-client";
import { RealLifeEntry } from "@/components/real-life-entry";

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
  const sp = useSearchParams();
  const dia = sp.get("dia");
  const minuta = sp.get("minuta");
  const { trainings, bodyEvals, measurements, body, mealOverrides, targets, rules, planBlocked, planDays, plansReady } = usePrototype();
  // Código QR de un PDF: abre la minuta dentro de la app (con sesión) y avisa si hay una versión más nueva.
  const [qr, setQr] = useState<{ text: string; start?: string } | null>(null);
  useEffect(() => {
    if (!minuta || !/^[0-9a-f-]{36}$/.test(minuta)) return;
    void getPlan(minuta).then((r) => {
      if (!r.ok) return setQr({ text: "No encontramos esa minuta en tu cuenta. Revisa que hayas entrado con la cuenta correcta." });
      const p = r.plan;
      const newer = planDays[p.start] && planDays[p.start].planId !== p.id;
      setQr({
        start: p.start,
        text: `${p.status === "archivada" ? "Esta minuta está archivada. " : ""}${newer ? "Hay una minuta más reciente para estos días: abajo ves la vigente. " : ""}Minuta del ${shortDate(p.start)} al ${shortDate(p.end)}, versión ${p.version}${p.version > 1 ? " (puede tener cambios posteriores al PDF)" : ""}.`,
      });
    });
  }, [minuta, planDays]);
  const weight = currentWeight(body, bodyEvals, measurements) ?? 70;
  const [adding, setAdding] = useState(false);
  const selected = dia && /^\d{4}-\d{2}-\d{2}$/.test(dia) ? dia : qr?.start ?? TODAY;
  const week = weekOf(selected).map((d) => (planDays[d] ? toPlanDay(planDays[d]) : buildDay(d, trainings, mealOverrides, targets ?? TARGETS, rules)));
  const day = week.find((d) => d.date === selected)!;
  const planned = dayPlanned(day);

  return (
    <div>
      <PageHeader title="Plan" subtitle={`Semana del ${shortDate(week[0].date)} al ${shortDate(week[6].date)}`} />
      <Segmented
        active="/plan"
        items={[
          { href: "/plan", label: "Minuta" },
          { href: "/plan/calendario", label: "Calendario" },
          { href: "/plan/semana", label: "Semana" },
        ]}
      />
      {planBlocked ? (
        // Sin plan automático por una situación de salud: no se muestra ninguna minuta ni objetivo de ejemplo.
        <PlanBlockedCard />
      ) : (
      <>
      <ProfileNotice extra={day.notices} />
      {qr && <p className="mt-3 rounded-2xl bg-surface-2 p-3 text-[13px] text-ink-2" data-testid="qr-aviso">{qr.text}</p>}
      <RealLifeEntry />

      {day.persisted ? (
        <Card className="mt-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[13px] text-ink-3">Tu minuta guardada</p>
              <p className="text-[15px] font-semibold">Versión {day.persisted.version}{day.persisted.status === "aviso" ? " · revisa este día" : ""}</p>
            </div>
            <div className="flex flex-col items-end gap-1">
              <Link href="/plan/generar" className="text-[13px] font-semibold text-accent-strong">Nueva minuta</Link>
              <Link href="/plan/minutas" className="text-[13px] text-ink-2">Mis minutas</Link>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Link href={`/plan/descargar?minuta=${day.persisted.planId}`} className="flex items-center justify-center gap-2 rounded-xl bg-accent px-3 py-2.5 text-[14px] font-semibold text-accent-ink">
              <Download className="size-4" /> Descargar mi minuta
            </Link>
            <Link href={`/plan/minutas/${day.persisted.planId}`} className="flex items-center justify-center gap-2 rounded-xl border border-line px-3 py-2.5 text-[14px] font-semibold">
              <History className="size-4" /> Versiones
            </Link>
          </div>
        </Card>
      ) : (
        plansReady && (
          <Card className="mt-3">
            <p className="flex items-center gap-2 text-[15px] font-semibold">
              <Sparkles className="size-4 text-accent-strong" /> Genera tu minuta personalizada
            </p>
            <p className="mt-1 text-[13px] text-ink-2">
              Para un día, una semana, 15 días o un mes, con tus gustos, restricciones, horarios y tiempo para cocinar. Lo que ves abajo es una minuta de ejemplo.
            </p>
            <Link href="/plan/generar" className="mt-3 flex h-11 items-center justify-center rounded-xl bg-accent text-[14px] font-semibold text-accent-ink">
              Generar mi minuta
            </Link>
          </Card>
        )
      )}

      <div className="mt-3 grid grid-cols-2 gap-2">
        <Link href="/compras" className="flex items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-3 text-[14px] font-semibold">
          <ShoppingCart className="size-4" /> Lista de compras
        </Link>
        <Link href="/meal-prep" className="flex items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-3 text-[14px] font-semibold">
          <ChefHat className="size-4" /> Meal prep
        </Link>
        <Link href="/juntos" data-testid="enlace-juntos" className="col-span-2 flex items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-3 text-[14px] font-semibold">
          <Users className="size-4" /> Comamos juntos
          <span className="ml-auto text-[12px] font-normal text-ink-3">Pareja o familia</span>
        </Link>
      </div>

      <div className="mt-4 flex items-center justify-between text-[13px] font-semibold">
        <Link href={`/plan?dia=${addDays(week[0].date, -7)}`} className="flex h-10 items-center gap-1 text-ink-2" aria-label="Semana anterior">
          <ChevronLeft className="size-4" /> Semana anterior
        </Link>
        <Link href={`/plan?dia=${addDays(week[0].date, 7)}`} className="flex h-10 items-center gap-1 text-ink-2" aria-label="Semana siguiente">
          Semana siguiente <ChevronRight className="size-4" />
        </Link>
      </div>
      <div className="no-scrollbar relative -mx-5 mt-1 flex gap-2 overflow-x-auto px-5">
        {week.map((d) => {
          const active = d.date === day.date;
          return (
            <Link
              key={d.date}
              href={`/plan?dia=${d.date}`}
              aria-current={active ? "date" : undefined}
              className={cx(
                "flex w-[60px] shrink-0 flex-col items-center rounded-2xl border py-2.5",
                active ? "border-transparent bg-ink text-bg" : "border-line bg-surface",
              )}
            >
              <span className="sr-only">
                {d.weekday} {Number(d.date.slice(8))}, día de {DAY_TYPE_LABEL[d.type].toLowerCase()}
                {d.date === TODAY ? ", hoy" : ""}
              </span>
              <span aria-hidden className={cx("text-[11px] font-medium", active ? "opacity-70" : "text-ink-3")}>{d.short}</span>
              <span aria-hidden className="tabular text-[18px] font-semibold">{Number(d.date.slice(8))}</span>
              {d.type === "descanso" ? <Moon className="mt-1 size-3 opacity-50" /> : <Dumbbell className="mt-1 size-3 text-accent-strong" />}
              {d.date === TODAY && <span aria-hidden className={cx("mt-0.5 text-[9px] font-semibold", active ? "" : "text-accent-strong")}>HOY</span>}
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

      {day.persisted && day.trainings.length !== trainings.filter((t) => t.date === day.date).length && (
        <p className="mt-2 rounded-2xl bg-surface-2 p-3 text-[13px] text-ink-2">
          Cambiaron tus entrenamientos de este día. La minuta guardada no cambia sola: ábrela y usa «Regenerar este día».
        </p>
      )}

      <div className="mt-3 space-y-2">
        {day.meals.map((m) => (
          <MealCard key={m.id} meal={m} showSwap />
        ))}
      </div>
      {day.meals.some((m) => m.persisted?.locked) && (
        <p className="mt-2 flex items-center gap-1 px-1 text-[12px] text-ink-3">
          <Lock className="size-3" /> Las comidas bloqueadas se mantienen al regenerar.
        </p>
      )}
      </>
      )}
    </div>
  );
}

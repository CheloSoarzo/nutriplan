"use client";

import { useToday } from "@/components/use-today";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { usePrototype } from "@/components/prototype-provider";
import { AddTraining } from "@/components/add-training";
import { ChefHat, ChevronLeft, ChevronRight, Download, Dumbbell, LifeBuoy, Lock, Moon, Plus, ShoppingCart, Sparkles, Users } from "lucide-react";
import { Card, PageHeader, Segmented, cx } from "@/components/ui";
import { ProfileNotice } from "@/components/profile-notice";
import { MealRow } from "@/components/meal-card";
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
      <PageHeader title="Plan" />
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
      <ProfileNotice />
      {qr && <p className="mt-3 rounded-2xl bg-surface-2 p-3 text-[13px] text-ink-2" data-testid="qr-aviso">{qr.text}</p>}

      {!day.persisted && plansReady && (
        <Link href="/plan/generar" className="mt-3 flex h-12 items-center justify-center gap-2 rounded-2xl bg-accent text-[15px] font-semibold text-accent-ink">
          <Sparkles className="size-4" /> Generar mi minuta
        </Link>
      )}

      <div className="mt-4 flex items-center justify-between text-[13px]">
        <Link href={`/plan?dia=${addDays(week[0].date, -7)}`} className="grid size-10 place-items-center rounded-full text-ink-2" aria-label="Semana anterior">
          <ChevronLeft className="size-5" />
        </Link>
        <p className="font-semibold text-ink-2">
          {shortDate(week[0].date)} – {shortDate(week[6].date)}
        </p>
        <Link href={`/plan?dia=${addDays(week[0].date, 7)}`} className="grid size-10 place-items-center rounded-full text-ink-2" aria-label="Semana siguiente">
          <ChevronRight className="size-5" />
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

      <Card className="mt-4 p-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[15px] font-semibold">
              {day.weekday} · día de {DAY_TYPE_LABEL[day.type].toLowerCase()}
            </p>
            {day.trainings.map((t) => (
              <p key={t.id} className="text-[13px] text-ink-2">
                {t.sport} · {t.time} · {t.durationMin} min
              </p>
            ))}
          </div>
          <p className="tabular shrink-0 text-right text-[13px] text-ink-3">
            <span className="text-[17px] font-semibold text-ink">{formatNumber(planned.kcal)}</span> de {formatNumber(day.target.kcal)} kcal
          </p>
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
          className="mt-1 flex h-11 w-full items-center justify-center gap-2 text-[13px] font-semibold text-ink-3"
        >
          <Plus className="size-4" /> Agregar entrenamiento a este día
        </button>
      )}

      {day.persisted && day.trainings.length !== trainings.filter((t) => t.date === day.date).length && (
        <p className="mt-2 rounded-2xl bg-surface-2 p-3 text-[13px] text-ink-2">
          Cambiaron tus entrenamientos de este día. La minuta guardada no cambia sola: ábrela y usa «Regenerar este día».
        </p>
      )}

      {/* «Plan simple»: cada plato en una fila (nombre y kcal); al tocarlo se abren ingredientes, preparación y «Cambiar». */}
      <Card className="mt-2 divide-y divide-line p-0">
        {day.meals.map((m) => (
          <MealRow key={m.id} meal={{ ...m, status: undefined }} />
        ))}
      </Card>
      {day.meals.some((m) => m.persisted?.locked) && (
        <p className="mt-2 flex items-center gap-1 px-1 text-[12px] text-ink-3">
          <Lock className="size-3" /> Las comidas bloqueadas se mantienen al regenerar.
        </p>
      )}

      {/* Lo secundario, al final: la minuta guardada y una fila con lo demás (descargar, compras, juntos, días que cambian). */}
      {day.persisted && (
        <p className="mt-5 px-1 text-[12px] text-ink-3">
          Tu minuta guardada · <span>Versión {day.persisted.version}</span>
          {day.persisted.status === "aviso" ? " · revisa este día" : ""}
        </p>
      )}
      <div className="no-scrollbar -mx-5 mt-2 flex gap-2 overflow-x-auto px-5 pb-1">
        {day.persisted && (
          <>
            <Link href={`/plan/descargar?minuta=${day.persisted.planId}`} className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-surface-2 px-3.5 text-[13px] font-semibold">
              <Download className="size-4" /> Descargar
            </Link>
            <Link href="/plan/generar" className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-surface-2 px-3.5 text-[13px] font-semibold">
              <Sparkles className="size-4" /> Nueva minuta
            </Link>
            <Link href="/plan/minutas" className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-surface-2 px-3.5 text-[13px] font-semibold">
              Mis minutas
            </Link>
          </>
        )}
        <Link href="/compras" className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-surface-2 px-3.5 text-[13px] font-semibold">
          <ShoppingCart className="size-4" /> Compras
        </Link>
        <Link href="/meal-prep" className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-surface-2 px-3.5 text-[13px] font-semibold">
          <ChefHat className="size-4" /> Meal prep
        </Link>
        <Link href="/juntos" data-testid="enlace-juntos" aria-label="Comamos juntos (pareja o familia)" className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-surface-2 px-3.5 text-[13px] font-semibold">
          <Users className="size-4" /> Juntos
        </Link>
        <Link href="/vida-real" data-testid="entrada-vida-real" className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-surface-2 px-3.5 text-[13px] font-semibold">
          <LifeBuoy className="size-4" /> ¿Cambió tu día?
        </Link>
      </div>
      </>
      )}
    </div>
  );
}

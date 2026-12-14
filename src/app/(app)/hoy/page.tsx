"use client";

import { BetaBadge } from "@/components/logo";
import { useToday } from "@/components/use-today";
import Link from "next/link";
import { useState } from "react";
import { Camera, Clock, Droplets, Dumbbell, Flag, Mic, Moon, Plus, Trash2, Type } from "lucide-react";
import { usePrototype, useDay } from "@/components/prototype-provider";
import { AddTraining } from "@/components/add-training";
import { Card, Chip, MacroBars, Ring, SectionTitle, cx } from "@/components/ui";
import { ProfileNotice } from "@/components/profile-notice";
import { PendingInviteBanner } from "@/components/pending-invite";
import { MealRow } from "@/components/meal-card";
import { FuelSteps } from "@/components/fuel-steps";
import { AssistantCard } from "@/components/assistant-card";
import { RealLifeEntry } from "@/components/real-life-entry";
import { competitionPrep, fuelPlan } from "@/core/sport-fuel";
import { DAY_TYPE_LABEL, formatNumber } from "@/core/nutrition";
import { render } from "@/core/personality";
import { daysBetween } from "@/mocks/plan";
import { slotFromPlan } from "@/core/meal-log";
import { useDaySummary } from "@/components/diary-client";
import { DayBalanceCard, PlanBlockedCard, WaterCard } from "@/components/diary-ui";
import { longDate, weekdayDate } from "@/lib/format";
import { currentWeight } from "@/lib/body-now";
import { DesktopAside } from "@/components/dashboard-aside";

// Pantalla 4 — Dashboard diario
export default function Hoy() {
  const TODAY = useToday();
  const { profile, removeTraining, bodyEvals, measurements, body, targets, planBlocked } = usePrototype();
  const day = useDay(TODAY);
  // Balance real del día desde el servidor (diario en PostgreSQL): única fuente de verdad.
  const { day: summary, error: summaryError, loading } = useDaySummary(TODAY);
  const [adding, setAdding] = useState(false);
  const left = summary?.balance.remaining?.kcal ?? null;
  const extraCarbs = targets ? day.target.carbs - targets.descanso.carbs : 0;
  const logged = new Set(summary?.meals.map((m) => m.plannedMealId).filter(Boolean));
  // Lo registrado en el diario que no fue la comida del plan, por momento: Hoy muestra lo que de verdad comiste.
  const ateBySlot = new Map<string, { title: string; kcal: number }[]>();
  for (const x of summary?.meals ?? []) {
    if (x.plannedMealId && logged.has(x.plannedMealId) && day.meals.some((m) => m.id === x.plannedMealId)) continue;
    const list = ateBySlot.get(x.slot) ?? [];
    list.push({ title: x.title ?? x.items.map((i) => i.name).join(", "), kcal: Math.round(x.totals.kcal) });
    ateBySlot.set(x.slot, list);
  }
  const weight = currentWeight(body, bodyEvals, measurements) ?? 70;
  const race = body?.competition && daysBetween(TODAY, body.competition.date) >= 0 ? body.competition : null;
  const daysToRace = race ? daysBetween(TODAY, race.date) : 0;
  const racePrep = race ? competitionPrep(race.expectedMin, weight) : [];
  const lunchPending = false;
  const main = day.trainings[0];
  const suggestions = [
    main ? `¿Qué como antes de ${main.sport.toLowerCase()}?` : "¿Por qué menos carbohidratos hoy?",
    lunchPending ? "Voy a almorzar fuera" : planBlocked ? "¿Qué comí hoy?" : "¿Cuántas calorías me quedan?",
    planBlocked ? "¿Qué comí ayer?" : "Cámbiame la cena",
  ];

  return (
    <div data-layout="wide" className="pt-[max(env(safe-area-inset-top),14px)] lg:pt-0">
      {/* Escritorio: dos columnas (el día a la izquierda; agua, semana y accesos a la derecha). Móvil: una columna. */}
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-8">
      <div className="min-w-0">
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-medium text-ink-3">{weekdayDate(TODAY)}</p>
        <BetaBadge />
      </div>
      <h1 className="mt-0.5 text-[22px] font-semibold leading-tight tracking-tight">{render("saludo", profile, {}, { variant: Number(TODAY.slice(8)) })}</h1>

      <PendingInviteBanner />
      <ProfileNotice extra={day.notices} />

      {/* En escritorio el asistente se abre en el panel lateral (barra superior). */}
      <div className="lg:hidden">
      <AssistantCard
        intro={
          planBlocked
            ? "Puedo ayudarte a registrar lo que comes. Tus objetivos los define tu profesional de salud."
            : render("intro_asistente", profile, { tipo: DAY_TYPE_LABEL[day.type].toLowerCase(), kcal: formatNumber(day.target.kcal) }, { variant: Number(TODAY.slice(8)) })
        }
        suggestions={suggestions}
      />
      </div>

      {planBlocked && <PlanBlockedCard />}

      <DayBalanceCard day={summary} loading={loading} error={summaryError} />
      <div className="mt-2 flex gap-2">
        <Link href="/registro" className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent text-[13px] font-semibold text-accent-ink">
          <Plus className="size-4" /> Registrar comida
        </Link>
        <Link href="/diario" className="inline-flex h-11 flex-1 items-center justify-center rounded-xl bg-surface-2 text-[13px] font-semibold">
          Ver diario{summary?.meals.length ? ` (${summary.meals.length})` : ""}
        </Link>
      </div>

      {!planBlocked && <RealLifeEntry />}

      {lunchPending && (
      <Card className="mt-3 flex items-start gap-3 border-accent/60">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-accent-ink">
          <Clock className="size-4" />
        </span>
        <div className="flex-1">
          <p className="text-[15px] leading-snug">{render("almuerzo_pendiente", profile, {})}</p>
          <div className="mt-3 flex gap-2">
            <Link href="/registro?modo=camara" className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-accent px-3 text-[13px] font-semibold text-accent-ink">
              <Camera className="size-4" /> Foto
            </Link>
            <Link href="/registro?modo=voz" className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-surface-2 px-3 text-[13px] font-semibold">
              <Mic className="size-4" /> Voz
            </Link>
            <Link href="/registro?modo=texto" className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-surface-2 px-3 text-[13px] font-semibold">
              <Type className="size-4" /> Texto
            </Link>
          </div>
        </div>
      </Card>
      )}

      {(adding || day.trainings.length > 0) && (
      <SectionTitle
        action={
          !adding && (
            <button onClick={() => setAdding(true)} className="-my-3 inline-flex h-11 items-center gap-1 px-1 text-[13px] font-semibold text-accent-strong">
              <Plus className="size-3.5" /> Agregar
            </button>
          )
        }
      >
        Entrenamiento
      </SectionTitle>
      )}
      {adding && <AddTraining date={TODAY} onClose={() => setAdding(false)} />}
      {!adding && day.trainings.length === 0 && (
        <div className="mt-3 flex h-11 items-center gap-2 rounded-2xl bg-surface-2 pl-3 text-[13px]">
          <Moon className="size-4 shrink-0 text-ink-3" aria-hidden />
          <p className="min-w-0 flex-1 truncate">
            <span className="font-semibold">Hoy es día de descanso</span>
            <span className="text-ink-3"> · ¿entrenas?</span>
          </p>
          <button onClick={() => setAdding(true)} aria-label="Agregar entrenamiento" className="inline-flex h-11 items-center gap-1 px-3 font-semibold text-accent-strong">
            <Plus className="size-4" /> Agregar
          </button>
        </div>
      )}
      {!adding && day.trainings.length > 0 && (
        <Card>
          <div className="space-y-4">
            {day.trainings.map((t) => (
              <div key={t.id}>
                <div className="flex items-center gap-3">
                  <span className="grid size-11 place-items-center rounded-2xl bg-surface-2">
                    <Dumbbell className="size-5" />
                  </span>
                  <div className="flex-1">
                    <p className="text-[16px] font-semibold">{t.sport}</p>
                    <p className="text-[13px] text-ink-3">
                      {t.time} · {t.durationMin} min{t.rpe ? ` · esfuerzo ${t.rpe}/10` : ""} · {t.done ? "realizado" : "planificado"}
                    </p>
                  </div>
                  <button aria-label={`Quitar ${t.sport}`} onClick={() => removeTraining(t.id)} className="-mr-2 grid size-11 place-items-center rounded-full text-ink-3">
                    <Trash2 className="size-4" />
                  </button>
                </div>
                <FuelSteps steps={fuelPlan(t, day.trainings, weight).steps} className="mt-3 rounded-2xl bg-surface-2 p-3" />
              </div>
            ))}
          </div>
          <p className="mt-3 text-[12px] text-ink-3">
            {extraCarbs > 0 ? `Tu día suma ${extraCarbs} g de carbohidratos frente a un día de descanso. ` : ""}Las kcal del reloj no se suman al plan.
          </p>
        </Card>
      )}

      {!planBlocked && (
        <>
          <SectionTitle action={<Link href="/plan" className="text-[13px] font-semibold text-accent-strong">Ver semana</Link>}>
            Comidas de hoy (plan)
          </SectionTitle>
          <Card className="divide-y divide-line p-0">
            {day.meals.map((m) => (
              <MealRow key={m.id} meal={logged.has(m.id) ? { ...m, status: "registrada" } : m} ate={logged.has(m.id) ? undefined : ateBySlot.get(slotFromPlan(m.slot))} />
            ))}
          </Card>
        </>
      )}

      </div>
      <aside aria-label="Resumen complementario" className="lg:sticky lg:top-[calc(var(--topbar-h)+24px)]">
      <div className="mt-3 grid grid-cols-2 gap-3 lg:mt-0 lg:grid-cols-1">
        <WaterCard day={summary} className="col-span-2 lg:col-span-1" />
        {race ? (
          <Card>
            <p className="flex items-center gap-1.5 text-[13px] text-ink-3">
              <Flag className="size-4 text-fat" /> Competencia
            </p>
            <p className="tabular mt-1 text-[22px] font-semibold">
              {daysToRace} <span className="text-[13px] font-normal text-ink-3">días</span>
            </p>
            <p className="mt-1 text-[13px] leading-snug text-ink-2">
              {race.name} · {longDate(race.date)}
            </p>
            {racePrep[0] && <p className="mt-2 text-[12px] text-ink-3">{racePrep[0].title}.</p>}
          </Card>
        ) : null}
      </div>
      <DesktopAside today={TODAY} />
      </aside>
      </div>
    </div>
  );
}

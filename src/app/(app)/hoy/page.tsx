"use client";

import Link from "next/link";
import { useState } from "react";
import { Camera, Clock, Droplets, Dumbbell, Flag, Mic, Moon, Plus, Trash2, Type } from "lucide-react";
import { usePrototype, useDay } from "@/components/prototype-provider";
import { AddTraining } from "@/components/add-training";
import { Card, Chip, MacroBars, Ring, SectionTitle, cx } from "@/components/ui";
import { ProfileNotice } from "@/components/profile-notice";
import { MealCard } from "@/components/meal-card";
import { FuelSteps } from "@/components/fuel-steps";
import { AssistantCard } from "@/components/assistant-card";
import { competitionPrep, fuelPlan } from "@/core/sport-fuel";
import { DAY_TYPE_LABEL, formatNumber } from "@/core/nutrition";
import { render } from "@/core/personality";
import { dayConsumed } from "@/lib/meals";
import { TARGETS, TODAY, daysBetween } from "@/mocks/plan";
import { longDate, weekdayDate } from "@/lib/format";
import { currentWeight } from "@/lib/body-now";

// Pantalla 4 — Dashboard diario
export default function Hoy() {
  const { profile, removeTraining, bodyEvals, measurements, body, targets } = usePrototype();
  const day = useDay(TODAY);
  const [adding, setAdding] = useState(false);
  const consumed = dayConsumed(day);
  const left = day.target.kcal - consumed.kcal;
  const extraCarbs = day.target.carbs - (targets ?? TARGETS).descanso.carbs;
  const [water, setWater] = useState(6);
  const weight = currentWeight(body, bodyEvals, measurements) ?? 70;
  const race = body?.competition && daysBetween(TODAY, body.competition.date) >= 0 ? body.competition : null;
  const daysToRace = race ? daysBetween(TODAY, race.date) : 0;
  const racePrep = race ? competitionPrep(race.expectedMin, weight) : [];
  const lunchPending = false;
  const main = day.trainings[0];
  const suggestions = [
    main ? `¿Qué como antes de ${main.sport.toLowerCase()}?` : "¿Por qué menos carbohidratos hoy?",
    lunchPending ? "Voy a almorzar fuera" : `Me quedan ${formatNumber(left)} kcal, ¿qué ceno?`,
    "Cámbiame la cena",
  ];

  return (
    <main className="pt-[max(env(safe-area-inset-top),14px)]">
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-medium text-ink-3">{weekdayDate(TODAY)}</p>
      </div>
      <h1 className="mt-0.5 text-[22px] font-semibold leading-tight tracking-tight">{render("saludo", profile, {}, { variant: Number(TODAY.slice(8)) })}</h1>

      <ProfileNotice />

      <AssistantCard
        intro={render("intro_asistente", profile, { tipo: DAY_TYPE_LABEL[day.type].toLowerCase(), kcal: formatNumber(day.target.kcal) }, { variant: Number(TODAY.slice(8)) })}
        suggestions={suggestions}
      />

      <Card className="mt-4">
        <div className="flex items-center gap-5">
          <Ring value={consumed.kcal} max={day.target.kcal}>
            <div>
              <p className="tabular text-[30px] font-semibold leading-none">{formatNumber(left)}</p>
              <p className="mt-1 text-[12px] text-ink-3">kcal restantes</p>
            </div>
          </Ring>
          <div className="flex-1 space-y-2">
            <Chip tone="accent">
              {day.type === "descanso" ? <Moon className="size-3.5" /> : <Dumbbell className="size-3.5" />} Día de {DAY_TYPE_LABEL[day.type].toLowerCase()}
            </Chip>
            <p className="tabular text-[14px] text-ink-2">
              <b className="text-ink">{formatNumber(consumed.kcal)}</b> de {formatNumber(day.target.kcal)} kcal
            </p>
          </div>
        </div>
        <div className="mt-5">
          <MacroBars value={consumed} target={day.target} />
        </div>
      </Card>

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
      {adding && <AddTraining date={TODAY} onClose={() => setAdding(false)} />}
      {!adding && day.trainings.length === 0 && (
        <Card className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-2xl bg-surface-2">
            <Moon className="size-5" />
          </span>
          <div className="flex-1">
            <p className="text-[15px] font-semibold">Hoy es día de descanso</p>
            <p className="text-[13px] text-ink-3">¿Entrenas hoy? Agrégalo y tu alimentación se ajusta.</p>
          </div>
          <button onClick={() => setAdding(true)} aria-label="Agregar entrenamiento" className="grid size-11 place-items-center rounded-full bg-accent text-accent-ink">
            <Plus className="size-5" />
          </button>
        </Card>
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

      <SectionTitle action={<Link href="/plan" className="text-[13px] font-semibold text-accent-strong">Ver semana</Link>}>
        Comidas de hoy
      </SectionTitle>
      <div className="space-y-2">
        {day.meals.map((m) => (
          <MealCard key={m.id} meal={m} showStatus />
        ))}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <Card>
          <p className="flex items-center gap-1.5 text-[13px] text-ink-3">
            <Droplets className="size-4 text-protein" /> Agua
          </p>
          <p className="tabular mt-1 text-[22px] font-semibold">
            {(water * 0.25).toLocaleString("es-CL")} <span className="text-[13px] font-normal text-ink-3">/ 3 L</span>
          </p>
          <div className="mt-2 flex gap-1">
            {Array.from({ length: 12 }).map((_, i) => (
              <span key={i} className={cx("h-5 flex-1 rounded-sm", i < water ? "bg-protein" : "bg-surface-2")} />
            ))}
          </div>
          <button onClick={() => setWater((w) => Math.min(12, w + 1))} className="mt-3 h-11 w-full rounded-xl bg-surface-2 text-[13px] font-semibold">
            + 250 ml
          </button>
        </Card>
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
        ) : (
          <Card>
            <p className="flex items-center gap-1.5 text-[13px] text-ink-3">
              <Flag className="size-4 text-fat" /> Competencia
            </p>
            <p className="mt-2 text-[13px] leading-snug text-ink-2">Sin competencia agendada.</p>
            <Link href="/anamnesis" className="mt-2 inline-block text-[13px] font-semibold text-accent-strong">
              Agregar en mi perfil
            </Link>
          </Card>
        )}
      </div>
    </main>
  );
}

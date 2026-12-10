"use client";

import Link from "next/link";
import { useState } from "react";
import { Camera, Check, Clock, Droplets, Dumbbell, Flag, Flame, Mic, ScanBarcode, Type } from "lucide-react";
import { usePrototype } from "@/components/prototype-provider";
import { Card, Chip, DemoBadge, MacroBars, MacroInline, Ring, SectionTitle, cx } from "@/components/ui";
import { DAY_TYPE_LABEL, formatNumber } from "@/core/nutrition";
import { render } from "@/core/personality";
import { dayConsumed, mealMacros } from "@/lib/meals";
import { TARGETS, TODAY, getDay } from "@/mocks/plan";
import { ADHERENCE, COMPETITION } from "@/mocks/demo";

const SOURCE_ICON = { foto: Camera, voz: Mic, texto: Type, "código": ScanBarcode } as const;

// Pantalla 4 — Dashboard diario
export default function Hoy() {
  const { profile } = usePrototype();
  const day = getDay(TODAY);
  const consumed = dayConsumed(day);
  const left = day.target.kcal - consumed.kcal;
  const extraCarbs = day.target.carbs - TARGETS.descanso.carbs;
  const [water, setWater] = useState(6);

  return (
    <main className="pt-[max(env(safe-area-inset-top),14px)]">
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-medium text-ink-3">Jueves 10 de diciembre</p>
        <DemoBadge />
      </div>
      <h1 className="mt-1 text-[26px] font-semibold leading-tight tracking-tight">
        {render("saludo", profile, { tipo: DAY_TYPE_LABEL[day.type].toLowerCase(), kcal: formatNumber(day.target.kcal) })}
      </h1>

      <Card className="mt-5">
        <div className="flex items-center gap-5">
          <Ring value={consumed.kcal} max={day.target.kcal}>
            <div>
              <p className="tabular text-[30px] font-semibold leading-none">{formatNumber(left)}</p>
              <p className="mt-1 text-[12px] text-ink-3">kcal restantes</p>
            </div>
          </Ring>
          <div className="flex-1 space-y-2">
            <Chip tone="accent">
              <Dumbbell className="size-3.5" /> Día de {DAY_TYPE_LABEL[day.type].toLowerCase()}
            </Chip>
            <p className="tabular text-[14px] text-ink-2">
              <b className="text-ink">{formatNumber(consumed.kcal)}</b> de {formatNumber(day.target.kcal)} kcal
            </p>
            <p className="flex items-center gap-1 text-[13px] text-ink-3">
              <Flame className="size-3.5 text-carbs" /> {ADHERENCE.streakDays} días seguidos registrando
            </p>
          </div>
        </div>
        <div className="mt-5">
          <MacroBars value={consumed} target={day.target} />
        </div>
      </Card>

      <Card className="mt-3 flex items-start gap-3 border-accent/60">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-accent-ink">
          <Clock className="size-4" />
        </span>
        <div className="flex-1">
          <p className="text-[15px] leading-snug">{render("almuerzo_pendiente", profile, {})}</p>
          <div className="mt-3 flex gap-2">
            <Link href="/registro?modo=camara" className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-accent px-3 text-[13px] font-semibold text-accent-ink">
              <Camera className="size-4" /> Foto
            </Link>
            <Link href="/registro?modo=voz" className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-surface-2 px-3 text-[13px] font-semibold">
              <Mic className="size-4" /> Voz
            </Link>
            <Link href="/registro?modo=texto" className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-surface-2 px-3 text-[13px] font-semibold">
              <Type className="size-4" /> Texto
            </Link>
          </div>
        </div>
      </Card>

      {day.training && (
        <>
          <SectionTitle action={<Link href="/entrenamiento" className="text-[13px] font-semibold text-accent-strong">Registrar</Link>}>
            Entrenamiento
          </SectionTitle>
          <Card>
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-2xl bg-surface-2">
                <Dumbbell className="size-5" />
              </span>
              <div className="flex-1">
                <p className="text-[16px] font-semibold">{day.training.title}</p>
                <p className="text-[13px] text-ink-3">
                  {day.training.time} · {day.training.duration} min · Templo M · planificado
                </p>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-[13px]">
              <div className="rounded-2xl bg-surface-2 p-3">
                <p className="text-ink-3">Ajuste del día</p>
                <p className="tabular mt-0.5 font-semibold">+{extraCarbs} g de carbohidratos</p>
              </div>
              <div className="rounded-2xl bg-surface-2 p-3">
                <p className="text-ink-3">Hidratación</p>
                <p className="tabular mt-0.5 font-semibold">+500 ml en la sesión</p>
              </div>
            </div>
            <p className="mt-2 text-[12px] text-ink-3">Comparado con un día de descanso. Las kcal del reloj no se suman al plan.</p>
          </Card>
        </>
      )}

      <SectionTitle action={<Link href="/plan" className="text-[13px] font-semibold text-accent-strong">Ver semana</Link>}>
        Comidas de hoy
      </SectionTitle>
      <div className="space-y-2">
        {day.meals.map((m) => {
          const mm = mealMacros(m);
          const SourceIcon = m.source ? SOURCE_ICON[m.source] : null;
          return (
            <Card key={m.id} className={cx("flex items-center gap-3 py-3", m.status === "pendiente" && "ring-2 ring-accent")}>
              <div
                className={cx(
                  "grid size-10 shrink-0 place-items-center rounded-2xl text-[12px] font-semibold",
                  m.status === "registrada" ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink-3",
                )}
              >
                {m.status === "registrada" ? <Check className="size-5" /> : m.time}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[12px] text-ink-3">
                  {m.slot} {m.status === "pendiente" && <span className="font-semibold text-accent-strong">· ahora</span>}
                </p>
                <p className="truncate text-[15px] font-medium">{m.title}</p>
                <MacroInline m={mm} />
              </div>
              <div className="text-right">
                <p className="tabular text-[15px] font-semibold">{formatNumber(mm.kcal)}</p>
                {SourceIcon ? <SourceIcon className="ml-auto mt-1 size-3.5 text-ink-3" /> : <p className="text-[11px] text-ink-3">kcal</p>}
              </div>
            </Card>
          );
        })}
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
          <button onClick={() => setWater((w) => Math.min(12, w + 1))} className="mt-3 h-9 w-full rounded-xl bg-surface-2 text-[13px] font-semibold">
            + 250 ml
          </button>
        </Card>
        <Card>
          <p className="flex items-center gap-1.5 text-[13px] text-ink-3">
            <Flag className="size-4 text-fat" /> Competencia
          </p>
          <p className="tabular mt-1 text-[22px] font-semibold">
            {COMPETITION.daysLeft} <span className="text-[13px] font-normal text-ink-3">días</span>
          </p>
          <p className="mt-1 text-[13px] leading-snug text-ink-2">Triatlón sprint · 17 de enero</p>
          <p className="mt-2 text-[11px] text-ink-3">La carga de carbohidratos empieza 2 días antes.</p>
        </Card>
      </div>
    </main>
  );
}

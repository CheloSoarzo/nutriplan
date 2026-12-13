"use client";

import { useToday } from "@/components/use-today";
import { useState } from "react";
import Link from "next/link";
import { ArrowRight, FileUp, Layers, Link2, Trash2, Undo2, Watch } from "lucide-react";
import { usePrototype, useDay } from "@/components/prototype-provider";
import { SPORTS as SPORT_LIST, familyOf } from "@/core/day-type";
import { DAY_TYPE_LABEL, formatNumber, type Macros, type DayType } from "@/core/nutrition";
import { buildDay } from "@/mocks/plan";
import { Button, Card, Chip, PageHeader, SectionTitle, cx } from "@/components/ui";
import { render } from "@/core/personality";
import { shortDate } from "@/lib/format";

// Pantalla 12 — Registro de entrenamiento
const SPORTS = SPORT_LIST.map((s) => s.name);

// Ninguna integración con relojes o plataformas está conectada todavía: se registra a mano (sin simular conexiones).
const CONNECTIONS = [
  { name: "Polar", state: "Próximamente · sin conexión", tone: "later" },
  { name: "Garmin", state: "Próximamente · requiere autorización de Garmin", tone: "later" },
  { name: "Suunto · Wahoo", state: "Próximamente · sin conexión", tone: "later" },
  { name: "Apple Salud · Health Connect", state: "Próximamente · requiere la app instalable", tone: "later" },
  { name: "Strava", state: "Próximamente · sin conexión", tone: "later" },
] as { name: string; state: string; tone: "ok" | "wait" | "later" }[];

export default function Entrenamiento() {
  const TODAY = useToday();
  const { profile, addTraining, removeTraining, trainings } = usePrototype();
  const today = useDay(TODAY);
  const [sport, setSport] = useState("Pesas");
  const [duration, setDuration] = useState(60);
  const [distance, setDistance] = useState(10);
  const [rpe, setRpe] = useState(7);
  const [time, setTime] = useState("18:00");
  const [hr, setHr] = useState("");
  const [elev, setElev] = useState("");
  const [saved, setSaved] = useState<{ id: string; before: DayType; beforeTarget: Macros } | null>(null);
  const isEndurance = familyOf(sport) === "resistencia" || sport === "Caminata";
  const afterDay = today;
  const after = afterDay.type;
  const recent = [...trainings].filter((t) => t.date <= TODAY).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)).slice(0, 6);

  const save = () => {
    const id = addTraining({
      date: TODAY,
      sport,
      time,
      durationMin: duration,
      distanceKm: isEndurance ? distance : undefined,
      rpe,
      avgHr: Number(hr) || undefined,
      elevationM: isEndurance ? Number(elev) || undefined : undefined,
      done: true,
      source: "Manual",
    });
    setSaved({ id, before: today.type, beforeTarget: today.target });
  };

  if (saved) {
    const dKcal = afterDay.target.kcal - saved.beforeTarget.kcal;
    const dCarbs = afterDay.target.carbs - saved.beforeTarget.carbs;
    return (
      <main>
        <PageHeader title="Entrenamiento listo" back="/hoy" />
        <Card className="rise">
          <p className="text-[18px] font-semibold leading-snug">{render(dCarbs > 0 ? "entreno_completado" : "entreno_sin_cambio", profile, { carbs: dCarbs })}</p>
          <p className="mt-2 text-[13px] text-ink-3">
            {sport} · {duration} min{isEndurance ? ` · ${distance} km` : ""} · esfuerzo {rpe}/10
          </p>
        </Card>
        <SectionTitle>Tu día cambió</SectionTitle>
        <Card>
          <div className="flex items-center gap-2 text-[14px]">
            <Chip>{DAY_TYPE_LABEL[saved.before]}</Chip>
            <ArrowRight className="size-4 text-ink-3" />
            <Chip tone="accent">{DAY_TYPE_LABEL[after]}</Chip>
          </div>
          <p className="tabular mt-3 text-[15px]">
            {dKcal === 0
              ? "Tu objetivo de hoy sigue igual."
              : `Objetivo de hoy: ${formatNumber(afterDay.target.kcal)} kcal (${dKcal > 0 ? "+" : ""}${formatNumber(dKcal)}) y ${afterDay.target.carbs} g de carbohidratos (${dCarbs > 0 ? "+" : ""}${dCarbs} g). La minuta de hoy ya se ajustó.`}
          </p>
          <p className="mt-2 text-[12px] text-ink-3">Las kcal del reloj no se suman: el ajuste depende del tipo de día.</p>
          <div className="mt-3 flex gap-2">
            <Link href="/hoy" className="flex h-12 flex-1 items-center justify-center rounded-2xl bg-accent text-[15px] font-semibold text-accent-ink">
              Ver mi día
            </Link>
            <Button
              variant="secondary"
              onClick={() => {
                removeTraining(saved.id);
                setSaved(null);
              }}
            >
              <Undo2 className="size-4" /> Deshacer
            </Button>
          </div>
        </Card>
      </main>
    );
  }

  return (
    <main>
      <PageHeader title="Entrenamiento" subtitle="Registrar sesión" back="/hoy" />

      <div className="flex flex-wrap gap-2">
        {SPORTS.map((s) => (
          <button key={s} onClick={() => setSport(s)}>
            <Chip active={sport === s} className="px-3 py-1.5 text-[13px]">
              {s}
            </Chip>
          </button>
        ))}
      </div>

      <Card className="mt-4 space-y-5">
        {isEndurance && (
          <label className="flex items-center justify-between text-[14px]">
            <span>Hora</span>
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="h-11 rounded-xl bg-surface-2 px-3 text-[15px] font-semibold" aria-label="Hora" />
          </label>
        )}
        <Slider label="Duración" value={duration} unit="min" min={10} max={300} step={5} onChange={setDuration} />
        {isEndurance && <Slider label="Distancia" value={distance} unit="km" min={1} max={180} step={1} onChange={setDistance} />}
        <div>
          <div className="flex justify-between text-[14px]">
            <span>Esfuerzo percibido</span>
            <span className="tabular font-semibold">{rpe}/10</span>
          </div>
          <div className="mt-2 grid grid-cols-10 gap-1">
            {Array.from({ length: 10 }).map((_, i) => (
              <button
                key={i}
                aria-label={`Esfuerzo ${i + 1}`}
                onClick={() => setRpe(i + 1)}
                className={cx("h-11 rounded-lg text-[12px] font-semibold", i < rpe ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink-3")}
              >
                {i + 1}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 text-[13px]">
          <label className="rounded-2xl bg-surface-2 px-3 py-2">
            <span className="block text-ink-3">FC media (opcional)</span>
            <input inputMode="numeric" placeholder="—" value={hr} onChange={(e) => setHr(e.target.value)} className="w-full bg-transparent text-[15px] font-semibold outline-none" />
          </label>
          <label className="rounded-2xl bg-surface-2 px-3 py-2">
            <span className="block text-ink-3">{isEndurance ? "Desnivel (m)" : "Hora"}</span>
            {isEndurance ? (
              <input inputMode="numeric" placeholder="—" value={elev} onChange={(e) => setElev(e.target.value)} className="w-full bg-transparent text-[15px] font-semibold outline-none" />
            ) : (
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="w-full bg-transparent text-[15px] font-semibold outline-none" aria-label="Hora" />
            )}
          </label>
        </div>
      </Card>

      <Button className="mt-4 w-full" onClick={save}>
        Guardar entrenamiento
      </Button>
      <button className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line py-3 text-[14px] font-medium text-ink-2">
        <FileUp className="size-4" /> Importar archivo FIT, TCX o GPX
      </button>

      <SectionTitle>Recientes</SectionTitle>
      <div className="space-y-2">
        {recent.map((a) => (
          <Card key={a.id} className="py-3">
            <div className="flex items-center justify-between gap-2">
              <p className="min-w-0 flex-1 truncate text-[15px] font-semibold">
                {a.sport}
                {a.title ? ` · ${a.title}` : ""}
              </p>
              <span className="shrink-0 text-[12px] text-ink-3">
                {a.date === TODAY ? "Hoy" : shortDate(a.date)} · {a.time}
              </span>
              <button aria-label={`Quitar ${a.sport}`} onClick={() => removeTraining(a.id)} className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full text-ink-3">
                <Trash2 className="size-4" />
              </button>
            </div>
            <p className="tabular text-[13px] text-ink-2">
              {a.durationMin} min
              {a.distanceKm ? ` · ${a.distanceKm.toLocaleString("es-CL")} km` : ""}
              {a.elevationM ? ` · ${a.elevationM} m+` : ""}
              {a.avgHr ? ` · ${a.avgHr} ppm` : ""}
              {a.rpe ? ` · esfuerzo ${a.rpe}/10` : ""}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {a.source && <Chip>{a.source}</Chip>}
              {a.dedupedFrom && (
                <Chip tone="accent">
                  <Layers className="size-3" /> Unificado: {a.dedupedFrom.join(" + ")}
                </Chip>
              )}
              {a.reportedKcal && <span className="text-[11px] text-ink-3">Reloj: {a.reportedKcal} kcal (referencial)</span>}
            </div>
          </Card>
        ))}
        <p className="px-1 text-[12px] text-ink-3">Los mismos entrenamientos que ves en Hoy, Plan y Calendario.</p>
      </div>

      <SectionTitle>Conexiones</SectionTitle>
      <Card className="divide-y divide-line p-0">
        {CONNECTIONS.map((c) => (
          <div key={c.name} className="flex items-center gap-3 px-4 py-3">
            <span className="grid size-9 place-items-center rounded-xl bg-surface-2">
              {c.tone === "ok" ? <Watch className="size-4" /> : <Link2 className="size-4" />}
            </span>
            <div className="flex-1">
              <p className="text-[14px] font-semibold">{c.name}</p>
              <p className="text-[12px] text-ink-3">{c.state}</p>
            </div>
            <span className={cx("size-2 rounded-full", c.tone === "ok" ? "bg-ok" : c.tone === "wait" ? "bg-carbs" : "bg-ink-3")} />
          </div>
        ))}
      </Card>
    </main>
  );
}

function Slider({ label, value, unit, min, max, step, onChange }: { label: string; value: number; unit: string; min: number; max: number; step: number; onChange: (n: number) => void }) {
  return (
    <div>
      <div className="flex justify-between text-[14px]">
        <span>{label}</span>
        <span className="tabular font-semibold">
          {value} {unit}
        </span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-2 w-full accent-[var(--accent)]" aria-label={label} />
    </div>
  );
}

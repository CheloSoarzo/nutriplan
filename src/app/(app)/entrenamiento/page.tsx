"use client";

import { useState } from "react";
import { Check, FileUp, Layers, Link2, Watch } from "lucide-react";
import { usePrototype } from "@/components/prototype-provider";
import { Button, Card, Chip, DemoBadge, PageHeader, SectionTitle, cx } from "@/components/ui";
import { render } from "@/core/personality";
import { ACTIVITIES } from "@/mocks/demo";
import { shortDate } from "@/lib/format";

// Pantalla 12 — Registro de entrenamiento
const SPORTS = ["Pesas", "Funcional", "Running", "Ciclismo", "Natación", "Trail", "Fútbol", "Tenis / pádel", "Yoga / movilidad", "Remo", "Artes marciales", "Caminata"];
const ENDURANCE = ["Running", "Ciclismo", "Natación", "Trail", "Remo", "Caminata"];

const CONNECTIONS = [
  { name: "Polar", state: "Conectado (simulado)", tone: "ok" },
  { name: "Garmin", state: "Adaptador listo · falta autorización comercial", tone: "wait" },
  { name: "Suunto · Wahoo", state: "Adaptadores listos · sin solicitar acceso", tone: "wait" },
  { name: "Apple Salud · Health Connect", state: "Con la app (Capacitor)", tone: "later" },
  { name: "Strava", state: "Postergado: importa tus archivos", tone: "later" },
] as const;

export default function Entrenamiento() {
  const { profile } = usePrototype();
  const [sport, setSport] = useState("Pesas");
  const [duration, setDuration] = useState(60);
  const [distance, setDistance] = useState(10);
  const [rpe, setRpe] = useState(7);
  const [saved, setSaved] = useState(false);
  const [applied, setApplied] = useState(false);
  const isEndurance = ENDURANCE.includes(sport);

  if (saved) {
    return (
      <main>
        <PageHeader title="Entrenamiento listo" back="/hoy" right={<DemoBadge />} />
        <Card className="rise">
          <p className="text-[18px] font-semibold leading-snug">{render("entreno_completado", profile, { carbs: 60 })}</p>
          <p className="mt-2 text-[13px] text-ink-3">
            {sport} · {duration} min{isEndurance ? ` · ${distance} km` : ""} · esfuerzo {rpe}/10
          </p>
        </Card>
        <SectionTitle>Propuesta para tu cena</SectionTitle>
        <Card>
          <p className="text-[15px]">
            Sumar <b>60 g de carbohidratos</b> a la cena (por ejemplo, +200 g de papas) y <b>500 ml</b> de agua.
          </p>
          <p className="mt-2 text-[12px] text-ink-3">
            No cambiamos tu plan sin tu confirmación. Las kcal del reloj no se suman: el ajuste lo calcula el motor según el tipo de día.
          </p>
          <div className="mt-3 flex gap-2">
            <Button className="flex-1" disabled={applied} onClick={() => setApplied(true)}>
              {applied ? <><Check className="size-4" /> Aplicado</> : "Aplicar"}
            </Button>
            <Button variant="secondary" className="flex-1" onClick={() => history.back()}>
              Ahora no
            </Button>
          </div>
        </Card>
      </main>
    );
  }

  return (
    <main>
      <PageHeader title="Entrenamiento" subtitle="Registrar sesión" back="/hoy" right={<DemoBadge />} />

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
                className={cx("h-8 rounded-lg text-[12px] font-semibold", i < rpe ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink-3")}
              >
                {i + 1}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 text-[13px]">
          <label className="rounded-2xl bg-surface-2 px-3 py-2">
            <span className="block text-ink-3">FC media (opcional)</span>
            <input inputMode="numeric" placeholder="—" className="w-full bg-transparent text-[15px] font-semibold outline-none" />
          </label>
          <label className="rounded-2xl bg-surface-2 px-3 py-2">
            <span className="block text-ink-3">{isEndurance ? "Desnivel (m)" : "Notas"}</span>
            <input placeholder="—" className="w-full bg-transparent text-[15px] font-semibold outline-none" />
          </label>
        </div>
      </Card>

      <Button className="mt-4 w-full" onClick={() => setSaved(true)}>
        Guardar entrenamiento
      </Button>
      <button className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line py-3 text-[14px] font-medium text-ink-2">
        <FileUp className="size-4" /> Importar archivo FIT, TCX o GPX
      </button>

      <SectionTitle>Recientes</SectionTitle>
      <div className="space-y-2">
        {ACTIVITIES.map((a) => (
          <Card key={a.id} className="py-3">
            <div className="flex items-center justify-between">
              <p className="text-[15px] font-semibold">
                {a.sport} · {a.title}
              </p>
              <span className="text-[12px] text-ink-3">{shortDate(a.date)}</span>
            </div>
            <p className="tabular mt-0.5 text-[13px] text-ink-2">
              {a.durationMin} min
              {a.distanceKm ? ` · ${a.distanceKm.toLocaleString("es-CL")} km` : ""}
              {a.elevationM ? ` · ${a.elevationM} m+` : ""}
              {a.avgHr ? ` · ${a.avgHr} ppm` : ""}
              {a.rpe ? ` · RPE ${a.rpe}` : ""}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <Chip>{a.source}</Chip>
              {a.dedupedFrom && (
                <Chip tone="accent">
                  <Layers className="size-3" /> Unificado: {a.dedupedFrom.join(" + ")}
                </Chip>
              )}
              {a.reportedKcal && <span className="text-[11px] text-ink-3">Reloj: {a.reportedKcal} kcal (referencial)</span>}
            </div>
          </Card>
        ))}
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

"use client";

// «Cambió mi entrenamiento» (C3): cambia el tipo, duración, intensidad u hora, o marca descanso. Reutiliza el motor
// deportivo: el servidor recalcula la referencia del día y ajusta solo las comidas pendientes (sin contar dos veces
// la energía, sin tocar el historial). El ejercicio nunca se usa como castigo.
import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import { ChangeSheet, Choice, ErrorNote, Saved, usePlanWeek } from "@/components/real-life";
import { TimeInput24 } from "@/components/time-input";
import { SPORTS } from "@/core/day-type";

type T = { sport: string; time: string; durationMin: number; rpe?: number };

export default function CambioEntrenamiento() {
  const { today, days, error } = usePlanWeek(7);
  const [date, setDate] = useState(today);
  const [list, setList] = useState<T[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState(false);
  const day = days?.find((d) => d.date === date);

  useEffect(() => {
    setList(day ? day.trainings.map((t) => ({ sport: t.sport, time: t.time, durationMin: t.durationMin })) : []);
  }, [day]);

  const set = (i: number, patch: Partial<T>) => setList((l) => l.map((t, j) => (j === i ? { ...t, ...patch } : t)));

  return (
    <main>
      <PageHeader title="Cambió mi entrenamiento" back="/vida-real" />
      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {(days ?? []).map((d) => (
          <Choice key={d.date} on={d.date === date} onClick={() => setDate(d.date)}>
            {d.date === today ? "Hoy" : d.date === tomorrowOf(today) ? "Mañana" : `${d.weekday.slice(0, 3)} ${Number(d.date.slice(8))}`}
          </Choice>
        ))}
      </div>
      {days && !day && <p className="mt-3 text-[14px] text-ink-2">No hay minuta para ese día.</p>}
      {day && (
        <>
          <SectionTitle>Entrenamientos del día</SectionTitle>
          {list.length === 0 && <p className="rounded-2xl bg-surface-2 p-3 text-[14px] text-ink-2">Día de descanso.</p>}
          <div className="space-y-2">
            {list.map((t, i) => (
              <Card key={i} className="space-y-2 py-3">
                <div className="flex items-center gap-2">
                  <label className="flex-1 text-[13px] text-ink-3">
                    Tipo
                    <select value={t.sport} onChange={(e) => set(i, { sport: e.target.value })} className="mt-1 h-11 w-full rounded-xl border border-line bg-surface px-2 text-[15px] text-ink">
                      {SPORTS.map((s) => (
                        <option key={s.name}>{s.name}</option>
                      ))}
                    </select>
                  </label>
                  <button aria-label="Quitar entrenamiento" onClick={() => setList((l) => l.filter((_, j) => j !== i))} className="mt-5 grid size-11 place-items-center text-ink-3">
                    <Trash2 className="size-4" />
                  </button>
                </div>
                <div className="flex flex-wrap items-end gap-3">
                  <div className="text-[13px] text-ink-3">
                    Hora
                    <div className="mt-1">
                      <TimeInput24 label="Hora del entrenamiento" value={t.time} onChange={(v) => set(i, { time: v })} />
                    </div>
                  </div>
                  <label className="text-[13px] text-ink-3">
                    Minutos
                    <input type="number" inputMode="numeric" min={10} max={600} value={t.durationMin} onChange={(e) => set(i, { durationMin: Number(e.target.value) })} className="mt-1 block h-11 w-24 rounded-xl border border-line bg-surface px-3 text-[15px] text-ink" />
                  </label>
                  <label className="text-[13px] text-ink-3">
                    Esfuerzo (1–10)
                    <input type="number" inputMode="numeric" min={1} max={10} value={t.rpe ?? ""} onChange={(e) => set(i, { rpe: e.target.value ? Number(e.target.value) : undefined })} className="mt-1 block h-11 w-24 rounded-xl border border-line bg-surface px-3 text-[15px] text-ink" />
                  </label>
                </div>
              </Card>
            ))}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button onClick={() => setList((l) => (l.length >= 4 ? l : [...l, { sport: "Running", time: "18:00", durationMin: 60 }]))} className="flex h-11 items-center justify-center gap-1 rounded-xl bg-surface-2 text-[14px] font-semibold">
              <Plus className="size-4" /> Agregar
            </button>
            <button onClick={() => setList([])} className="h-11 rounded-xl bg-surface-2 text-[14px] font-semibold">
              Día de descanso
            </button>
          </div>
          <button
            disabled={list.some((t) => t.durationMin < 10 || t.durationMin > 600)}
            onClick={() => setConfirm(true)}
            className="mt-4 h-12 w-full rounded-2xl bg-accent text-[15px] font-semibold text-accent-ink disabled:opacity-40"
          >
            Ver efecto en mi alimentación
          </button>
          <p className="mt-2 px-1 text-[12px] text-ink-3">Ajustamos solo lo pendiente; lo que ya registraste no cambia. Las kcal del reloj no se suman (evitamos contar dos veces).</p>
        </>
      )}
      {done && <Saved>Listo: tu entrenamiento y tus comidas pendientes quedaron actualizados.</Saved>}
      {confirm && day && (
        <ChangeSheet
          planId={day.planId}
          version={day.version}
          label="Cambio de entrenamiento"
          body={{ op: "training", date, trainings: list }}
          onClose={() => setConfirm(false)}
          onDone={() => {
            setConfirm(false);
            setDone(true);
          }}
        />
      )}
    </main>
  );
}

function tomorrowOf(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

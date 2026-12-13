"use client";

import { useToday } from "@/components/use-today";
import { useState } from "react";
import { ArrowRight, Check, Undo2, X } from "lucide-react";
import { usePrototype } from "./prototype-provider";
import { Button, Card, Chip, cx } from "./ui";
import { SPORTS, familyOf } from "@/core/day-type";
import { DAY_TYPE_LABEL, formatNumber } from "@/core/nutrition";
import { TARGETS, buildDay } from "@/mocks/plan";

const EFFORT = [
  { label: "Suave", rpe: 4 },
  { label: "Moderado", rpe: 6 },
  { label: "Duro", rpe: 8 },
  { label: "Máximo", rpe: 9 },
];

/** Hoja para agregar un entrenamiento a un día. Al guardarlo, el día deja de ser descanso y la minuta se recalcula. */
export function AddTraining({ date, onClose }: { date: string; onClose: () => void }) {
  const TODAY = useToday();
  const { trainings, addTraining, removeTraining, targets, rules, planBlocked } = usePrototype();
  const [sport, setSport] = useState("Pesas");
  const [time, setTime] = useState("19:00");
  const [duration, setDuration] = useState(60);
  const [rpe, setRpe] = useState(6);
  const [competition, setCompetition] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [beforeDay] = useState(() => buildDay(date, trainings, {}, targets ?? TARGETS, rules));
  const before = beforeDay.type;

  const draft = { id: "x", date, sport, time, durationMin: duration, rpe, competition, done: false };
  const previewDay = buildDay(date, [...trainings, draft], {}, targets ?? TARGETS, rules);
  const preview = previewDay.type;
  const afterDay = savedId ? buildDay(date, trainings, {}, targets ?? TARGETS, rules) : previewDay;
  const after = afterDay.type;
  const dKcal = afterDay.target.kcal - beforeDay.target.kcal;
  const dCarbs = afterDay.target.carbs - beforeDay.target.carbs;

  const save = () => setSavedId(addTraining({ date, sport, time, durationMin: duration, rpe, competition: competition || undefined, done: date < TODAY, source: "Manual" }));

  const undo = () => {
    if (savedId) removeTraining(savedId);
    onClose();
  };

  if (savedId) {
    return (
      <Card className="rise space-y-3 border-accent">
        <p className="flex items-center gap-2 text-[15px] font-semibold">
          <Check className="size-4 text-ok" /> {sport} agregado · {time}
        </p>
        <div className="flex items-center gap-2 text-[14px]">
          <Chip>{DAY_TYPE_LABEL[before]}</Chip>
          <ArrowRight className="size-4 text-ink-3" />
          <Chip tone="accent">{DAY_TYPE_LABEL[after]}</Chip>
        </div>
        <p className="tabular text-[14px] text-ink-2">
          {planBlocked
            ? "Quedó guardado en tus entrenamientos."
            : dKcal === 0
            ? "Tu objetivo del día sigue igual; la minuta ajustó los horarios alrededor de la sesión."
            : `Tu objetivo pasa a ${formatNumber(afterDay.target.kcal)} kcal (${dKcal > 0 ? "+" : ""}${formatNumber(dKcal)}) y ${afterDay.target.carbs} g de carbohidratos (${dCarbs > 0 ? "+" : ""}${dCarbs} g). La minuta del día ya se ajustó.`}
        </p>
        <div className="flex gap-2">
          <Button className="h-10 flex-1" onClick={onClose}>
            Listo
          </Button>
          <Button variant="secondary" className="h-10" onClick={undo}>
            <Undo2 className="size-4" /> Deshacer
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card className="rise space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-[16px] font-semibold">Agregar entrenamiento</p>
        <button aria-label="Cerrar" onClick={onClose} className="-mr-1.5 grid size-11 place-items-center rounded-full bg-surface-2">
          <X className="size-4" />
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {SPORTS.map((s) => (
          <button key={s.name} onClick={() => setSport(s.name)} aria-pressed={sport === s.name} className="py-0.5">
            <Chip active={sport === s.name} className="px-3 py-1.5 text-[13px]">
              {s.name}
            </Chip>
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="rounded-2xl bg-surface-2 px-3 py-2">
          <span className="block text-[12px] text-ink-3">Hora</span>
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="w-full bg-transparent text-[16px] font-semibold outline-none" />
        </label>
        <label className="rounded-2xl bg-surface-2 px-3 py-2">
          <span className="block text-[12px] text-ink-3">Duración</span>
          <span className="flex items-center gap-1">
            <input
              type="number"
              inputMode="numeric"
              min={10}
              max={600}
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value) || 0)}
              className="w-full bg-transparent text-[16px] font-semibold outline-none"
              aria-label="Duración en minutos"
            />
            <span className="text-[13px] text-ink-3">min</span>
          </span>
        </label>
      </div>
      <div>
        <p className="mb-1.5 text-[12px] text-ink-3">Esfuerzo</p>
        <div className="grid grid-cols-4 gap-1.5">
          {EFFORT.map((e) => (
            <button
              key={e.rpe}
              onClick={() => setRpe(e.rpe)}
              aria-pressed={rpe === e.rpe}
              className={cx("h-11 rounded-xl text-[13px] font-semibold", rpe === e.rpe ? "bg-ink text-bg" : "bg-surface-2 text-ink-2")}
            >
              {e.label}
            </button>
          ))}
        </div>
      </div>
      <label className="flex min-h-11 items-center justify-between gap-3 text-[14px]">
        <span>Es una competencia</span>
        <input type="checkbox" checked={competition} onChange={(e) => setCompetition(e.target.checked)} className="size-5 accent-[var(--accent)]" />
      </label>
      <p className={cx("rounded-2xl p-3 text-[13px]", preview === before ? "bg-surface-2 text-ink-2" : "bg-accent/20 text-ink")}>
        {familyOf(sport) === "bajo impacto"
          ? `${sport} no cambia el día: sigue siendo ${DAY_TYPE_LABEL[before].toLowerCase()}.`
          : `Este día pasa de ${DAY_TYPE_LABEL[before].toLowerCase()} a ${DAY_TYPE_LABEL[preview].toLowerCase()}${planBlocked ? "." : `: ${formatNumber(previewDay.target.kcal)} kcal.`}`}
      </p>
      <Button className="w-full" onClick={save} disabled={duration < 10}>
        Agregar al día
      </Button>
    </Card>
  );
}

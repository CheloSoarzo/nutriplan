"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { usePrototype } from "@/components/prototype-provider";
import { AddTraining } from "@/components/add-training";
import { dayTypeFor, type Training } from "@/core/day-type";
import { CalendarPlus, ChefHat, Dumbbell, Flag, Plus, Ruler, ShoppingCart, Trash2, UtensilsCrossed } from "lucide-react";
import { Card, DemoBadge, PageHeader, SectionTitle, Segmented, cx } from "@/components/ui";
import { DAY_TYPE_LABEL, type DayType } from "@/core/nutrition";
import { TODAY } from "@/mocks/plan";
import { COMPETITION, MEAL_PREP, NEXT_EVAL } from "@/mocks/demo";
import type { BodyEval } from "@/core/body";
import { competitionPrep } from "@/core/sport-fuel";
import { FuelSteps } from "@/components/fuel-steps";
import { longDate } from "@/lib/format";

// Pantalla 6 — Calendario integrado (entrenamientos, tipo de día, evaluaciones, compras, meal prep)

type Ev = { kind: "entreno" | "eval" | "compras" | "prep" | "competencia"; title: string; time?: string; done?: boolean; training?: Training };

// Todo día parte como descanso; solo los entrenamientos que agrega la persona cambian el tipo de día.
function dayInfo(d: number, trainings: Training[], evals: BodyEval[]) {
  const date = new Date(Date.UTC(2026, 11, d));
  const iso = date.toISOString().slice(0, 10);
  const own = trainings.filter((t) => t.date === iso).sort((a, b) => a.time.localeCompare(b.time));
  const events: Ev[] = own.map((t) => ({
    kind: "entreno",
    title: `${t.sport} · ${t.durationMin} min`,
    time: t.time,
    done: t.done,
    training: t,
  }));
  if (evals.some((e) => e.date === iso)) events.push({ kind: "eval", title: "Evaluación de bioimpedancia", time: "Registrada", done: true });
  if (date.getUTCDay() === 6 && d > 10) events.push({ kind: "compras", title: "Compras de la semana", time: "11:00" });
  if (date.getUTCDay() === 0) events.push({ kind: "prep", title: `Meal prep (${MEAL_PREP.totalMin} min)`, time: "17:00", done: iso < TODAY });
  if (iso === NEXT_EVAL.date) events.push({ kind: "eval", title: `Evaluación de bioimpedancia · ${NEXT_EVAL.place}`, time: NEXT_EVAL.time });
  return { iso, type: dayTypeFor(own), events };
}

const ICON = { entreno: Dumbbell, eval: Ruler, compras: ShoppingCart, prep: ChefHat, competencia: Flag } as const;
const COLOR: Record<DayType, string> = {
  descanso: "bg-ink-3",
  fuerza: "bg-protein",
  aerobico: "bg-accent",
  intenso: "bg-fat",
  prolongado: "bg-carbs",
  doble: "bg-fat",
  competencia: "bg-fat",
  recuperacion: "bg-ink-3",
};

export default function Calendario() {
  return (
    <Suspense>
      <Cal />
    </Suspense>
  );
}

function Cal() {
  const dia = useSearchParams().get("dia");
  const { trainings, removeTraining, bodyEvals } = usePrototype();
  const weight = bodyEvals[bodyEvals.length - 1]?.weightKg ?? 80;
  const [adding, setAdding] = useState(false);
  const selected = Number((dia ?? TODAY).slice(8)) || 10;
  const info = dayInfo(selected, trainings, bodyEvals);
  const offset = 1; // 1 de diciembre de 2026 es martes (semana de lunes a domingo)

  return (
    <main>
      <PageHeader title="Plan" subtitle="Diciembre de 2026" right={<DemoBadge />} />
      <Segmented
        active="/plan/calendario"
        items={[
          { href: "/plan", label: "Minuta" },
          { href: "/plan/calendario", label: "Calendario" },
        ]}
      />

      <Card className="mt-4 px-3">
        <div className="grid grid-cols-7 text-center text-[11px] font-medium text-ink-3">
          {["L", "M", "M", "J", "V", "S", "D"].map((d, i) => (
            <span key={i} className="py-1">
              {d}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-y-1">
          {Array.from({ length: offset }).map((_, i) => (
            <span key={`e${i}`} />
          ))}
          {Array.from({ length: 31 }).map((_, i) => {
            const d = i + 1;
            const di = dayInfo(d, trainings, bodyEvals);
            const isSel = d === selected;
            const isToday = di.iso === TODAY;
            return (
              <Link
                key={d}
                href={`/plan/calendario?dia=${di.iso}`}
                aria-label={`${d} de diciembre, ${DAY_TYPE_LABEL[di.type].toLowerCase()}${di.events.length ? `, ${di.events.length} evento${di.events.length > 1 ? "s" : ""}` : ""}`}
                aria-current={isSel ? "date" : undefined}
                className={cx(
                  "mx-auto flex h-12 w-11 flex-col items-center justify-center rounded-xl",
                  isSel ? "bg-ink text-bg" : isToday ? "bg-accent text-accent-ink" : "",
                )}
              >
                <span className="tabular text-[15px] font-medium">{d}</span>
                <span className="mt-0.5 flex gap-0.5">
                  {di.type !== "descanso" && <i className={cx("size-1.5 rounded-full", COLOR[di.type])} />}
                  {di.events.some((e) => e.kind !== "entreno") && <i className="size-1.5 rounded-full bg-fat" />}
                </span>
              </Link>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 px-1 text-[11px] text-ink-3">
          <span className="inline-flex items-center gap-1">Sin punto = descanso</span>
          {(["fuerza", "aerobico", "intenso", "prolongado"] as DayType[]).map((t) => (
            <span key={t} className="inline-flex items-center gap-1">
              <i className={cx("size-2 rounded-full", COLOR[t])} /> {DAY_TYPE_LABEL[t]}
            </span>
          ))}
          <span className="inline-flex items-center gap-1">
            <i className="size-2 rounded-full bg-fat" /> Evento
          </span>
        </div>
      </Card>

      <SectionTitle>{longDate(info.iso)} · {DAY_TYPE_LABEL[info.type]}</SectionTitle>
      <div className="space-y-2">
        {info.events.length === 0 && <Card className="text-[14px] text-ink-3">Sin entrenamientos: día de descanso.</Card>}
        {info.events.map((e, i) => {
          const Icon = ICON[e.kind];
          return (
            <Card key={i} className="flex items-center gap-3 py-3">
              <span className="grid size-10 place-items-center rounded-2xl bg-surface-2">
                <Icon className="size-[18px]" />
              </span>
              <div className="flex-1">
                <p className="text-[15px] font-medium">{e.title}</p>
                <p className="text-[12px] text-ink-3">
                  {e.time} {e.kind === "eval" && e.done ? "" : e.done ? "· realizado" : "· planificado"}
                </p>
              </div>
              {e.training && (
                <button aria-label={`Quitar ${e.training.sport}`} onClick={() => removeTraining(e.training!.id)} className="-mr-2 grid size-11 place-items-center rounded-full text-ink-3">
                  <Trash2 className="size-4" />
                </button>
              )}
            </Card>
          );
        })}
        {adding ? (
          <AddTraining key={info.iso} date={info.iso} onClose={() => setAdding(false)} />
        ) : (
          <button
            onClick={() => setAdding(true)}
            className="flex w-full items-center justify-center gap-2 rounded-3xl border border-dashed border-line py-3 text-[14px] font-semibold text-ink-2"
          >
            <Plus className="size-4" /> Agregar entrenamiento
          </button>
        )}
        <Link
          href={`/plan?dia=${info.iso}`}
          className="flex items-center gap-3 rounded-3xl bg-accent p-4 text-accent-ink"
        >
          <UtensilsCrossed className="size-5" />
          <span className="flex-1 text-[15px] font-semibold">Ver la nutrición de este día</span>
          <span aria-hidden>→</span>
        </Link>
      </div>

      <SectionTitle>Próximo</SectionTitle>
      <Card>
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-2xl bg-fat/15 text-fat">
            <Flag className="size-5" />
          </span>
          <div className="flex-1">
            <p className="text-[15px] font-semibold">{COMPETITION.name}</p>
            <p className="text-[12px] text-ink-3">
              {longDate(COMPETITION.date)} · prioridad {COMPETITION.priority} · {COMPETITION.expectedMin} min estimados
            </p>
          </div>
        </div>
        <FuelSteps steps={competitionPrep(COMPETITION.expectedMin, weight)} className="mt-3 border-t border-line pt-3" />
        <p className="mt-2 text-[11px] text-ink-3">Borrador según guías generales de nutrición deportiva; lo valida tu nutricionista.</p>
      </Card>

      <button disabled className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line py-3 text-[13px] text-ink-3">
        <CalendarPlus className="size-4" /> Suscribirse desde Google o Apple Calendar (enlace ICS privado, próxima fase)
      </button>
    </main>
  );
}

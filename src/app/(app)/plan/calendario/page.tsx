"use client";

import { useToday } from "@/components/use-today";
import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { usePrototype } from "@/components/prototype-provider";
import { AddTraining } from "@/components/add-training";
import { dayTypeFor, type Training } from "@/core/day-type";
import { CalendarPlus, ChevronLeft, ChevronRight, Dumbbell, Flag, Plus, Ruler, Trash2, UtensilsCrossed } from "lucide-react";
import { Card, PageHeader, SectionTitle, Segmented, cx } from "@/components/ui";
import { DAY_TYPE_LABEL, type DayType } from "@/core/nutrition";

import type { BodyEval } from "@/core/body";
import { competitionPrep } from "@/core/sport-fuel";
import { FuelSteps } from "@/components/fuel-steps";
import { longDate } from "@/lib/format";
import { currentWeight } from "@/lib/body-now";
import type { BodyProfile } from "@/core/targets";

// Pantalla 6 — Calendario integrado (entrenamientos, tipo de día, evaluaciones, compras, meal prep)

type Ev = { kind: "entreno" | "eval" | "competencia"; title: string; time?: string; done?: boolean; training?: Training };

// Todo día parte como descanso; solo los entrenamientos que agrega la persona cambian el tipo de día.
function dayInfo(iso: string, trainings: Training[], evals: BodyEval[], body: BodyProfile | null) {
  const own = trainings.filter((t) => t.date === iso).sort((a, b) => a.time.localeCompare(b.time));
  const events: Ev[] = own.map((t) => ({
    kind: "entreno",
    title: `${t.sport} · ${t.durationMin} min`,
    time: t.time,
    done: t.done,
    training: t,
  }));
  if (evals.some((e) => e.date === iso)) events.push({ kind: "eval", title: "Evaluación de bioimpedancia", time: "Registrada", done: true });
  if (body?.competition?.date === iso) events.push({ kind: "competencia", title: body.competition.name || "Competencia", time: `${body.competition.expectedMin} min estimados` });
  return { iso, type: dayTypeFor(own), events };
}

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const pad2 = (n: number) => String(n).padStart(2, "0");

const ICON = { entreno: Dumbbell, eval: Ruler, competencia: Flag } as const;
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
  const TODAY = useToday();
  const dia = useSearchParams().get("dia");
  const { trainings, removeTraining, bodyEvals, measurements, body } = usePrototype();
  const weight = currentWeight(body, bodyEvals, measurements) ?? 70;
  const [adding, setAdding] = useState(false);
  const selected = dia && /^\d{4}-\d{2}-\d{2}$/.test(dia) ? dia : TODAY;
  const year = Number(selected.slice(0, 4));
  const month = Number(selected.slice(5, 7)); // 1-12
  const ym = `${year}-${pad2(month)}`;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const offset = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7; // semana de lunes a domingo
  const shift = (n: number) => {
    const d = new Date(Date.UTC(year, month - 1 + n, 1));
    return d.toISOString().slice(0, 10);
  };
  const info = dayInfo(selected, trainings, bodyEvals, body);
  const comp = body?.competition && body.competition.date >= TODAY ? body.competition : null;

  return (
    <main>
      <PageHeader title="Plan" subtitle={`${MONTHS[month - 1][0].toUpperCase()}${MONTHS[month - 1].slice(1)} de ${year}`} />
      <Segmented
        active="/plan/calendario"
        items={[
          { href: "/plan", label: "Minuta" },
          { href: "/plan/calendario", label: "Calendario" },
          { href: "/plan/semana", label: "Semana" },
        ]}
      />

      <Card className="mt-4 px-3">
        <div className="mb-2 flex items-center justify-between px-1">
          <Link href={`/plan/calendario?dia=${shift(-1)}`} aria-label="Mes anterior" className="grid size-11 place-items-center rounded-full">
            <ChevronLeft className="size-5" />
          </Link>
          <span className="text-[14px] font-semibold">{MONTHS[month - 1]} {year}</span>
          <Link href={`/plan/calendario?dia=${shift(1)}`} aria-label="Mes siguiente" className="grid size-11 place-items-center rounded-full">
            <ChevronRight className="size-5" />
          </Link>
        </div>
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
          {Array.from({ length: daysInMonth }).map((_, i) => {
            const d = i + 1;
            const di = dayInfo(`${ym}-${pad2(d)}`, trainings, bodyEvals, body);
            const isSel = di.iso === selected;
            const isToday = di.iso === TODAY;
            return (
              <Link
                key={d}
                href={`/plan/calendario?dia=${di.iso}`}
                aria-label={`${d} de ${MONTHS[month - 1]}, ${DAY_TYPE_LABEL[di.type].toLowerCase()}${di.events.length ? `, ${di.events.length} evento${di.events.length > 1 ? "s" : ""}` : ""}`}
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

      <SectionTitle>Próxima competencia</SectionTitle>
      {comp ? (
        <Card>
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-2xl bg-fat/15 text-fat">
              <Flag className="size-5" />
            </span>
            <div className="flex-1">
              <p className="text-[15px] font-semibold">{comp.name || "Competencia"}</p>
              <p className="text-[12px] text-ink-3">
                {longDate(comp.date)} · {comp.expectedMin} min estimados
              </p>
            </div>
          </div>
          <FuelSteps steps={competitionPrep(comp.expectedMin, weight)} className="mt-3 border-t border-line pt-3" />
          <p className="mt-2 text-[11px] text-ink-3">Borrador según guías generales de nutrición deportiva; lo valida tu nutricionista.</p>
        </Card>
      ) : (
        <Link href="/anamnesis" className="block">
          <Card className="text-[14px] text-ink-3">Sin competencias. Agrégala en tu perfil para preparar la carga y el día de la prueba.</Card>
        </Link>
      )}

      <button disabled className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line py-3 text-[13px] text-ink-3">
        <CalendarPlus className="size-4" /> Suscribirse desde Google o Apple Calendar (enlace ICS privado, próxima fase)
      </button>
    </main>
  );
}

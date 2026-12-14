"use client";

// Calendario semanal (fase D). Escritorio y tablet horizontal: los 7 días a la vez, por momento del día, con
// entrenamientos y comidas compartidas. Al elegir una comida se abre un panel lateral con ingredientes y preparación
// y las MISMAS operaciones de la minuta (cambiar plato o ingrediente, porción, hora, bloquear, registrar, Momento
// FUN), con sus vistas previas, restricciones y versiones. Móvil: los días se apilan.
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarRange, ChevronLeft, ChevronRight, Dumbbell, Lock, PartyPopper, Users, X } from "lucide-react";
import { usePrototype } from "@/components/prototype-provider";
import { useToday } from "@/components/use-today";
import { EmptyState, PageHeader, cx } from "@/components/ui";
import { MealDetail } from "@/components/meal-detail";
import { addDays } from "@/core/dates";
import { shortDate } from "@/lib/format";
import type { PersistedDay } from "@/components/plan-client";

const ROWS: { key: string; label: string; slots: string[] }[] = [
  { key: "desayuno", label: "Desayuno", slots: ["desayuno"] },
  { key: "colacion", label: "Colaciones", slots: ["colacion", "post", "durante"] },
  { key: "almuerzo", label: "Almuerzo", slots: ["almuerzo"] },
  { key: "once", label: "Once", slots: ["once"] },
  { key: "cena", label: "Cena", slots: ["cena"] },
];
const WDS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const wd = (iso: string) => WDS[new Date(`${iso}T12:00:00Z`).getUTCDay()];

export default function Semana() {
  return (
    <Suspense>
      <Week />
    </Suspense>
  );
}

function Week() {
  const today = useToday();
  const sp = useSearchParams();
  const router = useRouter();
  const start = sp.get("desde");
  // 7 días seguidos desde la fecha elegida (por defecto hoy): la semana de la persona, no la del calendario.
  const first = start && /^\d{4}-\d{2}-\d{2}$/.test(start) ? start : today;
  const dates = Array.from({ length: 7 }, (_, i) => addDays(first, i));
  const { planDays, trainings, plansReady, planBlocked } = usePrototype();
  const [open, setOpen] = useState<string | null>(null);
  const go = (d: string) => router.replace(`/plan/semana?desde=${d}`);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const days = dates.map((d) => ({ date: d, day: planDays[d] as PersistedDay | undefined, trainings: trainings.filter((t) => t.date === d) }));
  const any = days.some((d) => d.day);

  return (
    <div data-layout="wide" className={cx(open && "lg:pr-[min(460px,40vw)]")}>
      <PageHeader
        title="Calendario semanal"
        subtitle={`Del ${shortDate(dates[0])} al ${shortDate(dates[6])}`}
        back="/plan"
        right={
          <div className="flex items-center gap-1">
            <button type="button" aria-label="Semana anterior" onClick={() => go(addDays(dates[0], -7))} className="grid size-11 place-items-center rounded-full border border-line bg-surface">
              <ChevronLeft className="size-5" />
            </button>
            <button type="button" onClick={() => go(today)} className="h-11 rounded-full border border-line bg-surface px-4 text-[13px] font-semibold">
              Hoy
            </button>
            <button type="button" aria-label="Semana siguiente" onClick={() => go(addDays(dates[0], 7))} className="grid size-11 place-items-center rounded-full border border-line bg-surface">
              <ChevronRight className="size-5" />
            </button>
          </div>
        }
      />
      {planBlocked ? (
        <EmptyState icon={CalendarRange} title="Sin minuta automática" text="Tu perfil indica una situación de salud en la que el plan lo define tu profesional." />
      ) : !plansReady ? (
        <p className="text-caption text-ink-3">Cargando tu minuta…</p>
      ) : !any ? (
        <EmptyState
          icon={CalendarRange}
          title="Esta semana no tiene minuta"
          text="Genera una minuta para ver los 7 días, tus entrenamientos y las comidas compartidas."
          action={<Link href="/plan/generar" className="inline-flex h-11 items-center rounded-control bg-accent px-4 text-[14px] font-semibold text-accent-ink">Generar minuta</Link>}
        />
      ) : (
        <>
          {/* Escritorio / tablet horizontal: grilla de 7 columnas. */}
          <div className="hidden overflow-x-auto md:block" role="grid" aria-label="Minuta de la semana">
            <div className="grid min-w-[880px] grid-cols-[96px_repeat(7,minmax(0,1fr))] gap-px overflow-hidden rounded-card border border-line bg-line">
              <div role="row" className="contents">
              <div className="bg-surface-2" role="columnheader" aria-label="Momento" />
              {days.map((d) => (
                <div key={d.date} role="columnheader" className={cx("bg-surface-2 px-2 py-2", d.date === today && "bg-accent/30")}>
                  <p className="text-[13px] font-semibold">
                    {wd(d.date)} {Number(d.date.slice(8))}
                  </p>
                  {d.trainings.map((t) => (
                    <p key={t.id} className="mt-0.5 flex items-center gap-1 truncate text-micro text-ink-2" title={`${t.sport} ${t.time}`}>
                      <Dumbbell className="size-3 shrink-0" aria-hidden /> {t.time} {t.sport}
                    </p>
                  ))}
                </div>
              ))}
              </div>
              {ROWS.map((r) => (
                <Row key={r.key} label={r.label} slots={r.slots} days={days} onOpen={setOpen} open={open} />
              ))}
            </div>
          </div>
          {/* Móvil: un día bajo otro. */}
          <div className="space-y-3 md:hidden">
            {days.map((d) => (
              <section key={d.date} aria-label={`${wd(d.date)} ${d.date}`} className="rounded-card border border-line bg-surface p-3">
                <p className="text-[14px] font-semibold">
                  {wd(d.date)} {shortDate(d.date)}
                </p>
                {!d.day && <p className="text-caption text-ink-3">Sin minuta.</p>}
                <ul className="mt-1 space-y-1">
                  {d.day?.meals.map((m, k) => (
                    <li key={k}>
                      <MealButton day={d.day!} idx={k} onOpen={setOpen} active={open === d.day!.refs[k]} showLabel />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-micro text-ink-3">
            <span className="inline-flex items-center gap-1"><Users className="size-3.5" aria-hidden /> comida del grupo</span>
            <span className="inline-flex items-center gap-1"><Lock className="size-3.5" aria-hidden /> bloqueada</span>
            <span className="inline-flex items-center gap-1"><PartyPopper className="size-3.5" aria-hidden /> Momento FUN</span>
          </p>
        </>
      )}

      {open && (
        <>
          <button aria-label="Cerrar detalle" className="fixed inset-0 z-[64] bg-scrim lg:hidden" onClick={() => setOpen(null)} />
          <aside role="dialog" aria-label="Detalle de la comida" className="fixed inset-y-0 right-0 z-[65] flex w-full flex-col border-l border-line bg-bg shadow-pop sm:w-[min(460px,100vw)]">
            <div className="flex h-[var(--topbar-h)] shrink-0 items-center justify-between border-b border-line px-5">
              <p className="text-[15px] font-semibold">Comida</p>
              <button type="button" aria-label="Cerrar" onClick={() => setOpen(null)} className="grid size-10 place-items-center rounded-full hover:bg-surface-2">
                <X className="size-5" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-10 pt-4">
              <Suspense>
                <MealDetail key={open} refId={open} embedded onSaved={(ref) => setOpen(ref)} />
              </Suspense>
            </div>
          </aside>
        </>
      )}
    </div>
  );
}

type DayRef = { date: string; day: PersistedDay | undefined };

function Row({ label, slots, days, onOpen, open }: { label: string; slots: string[]; days: DayRef[]; onOpen: (ref: string) => void; open: string | null }) {
  return (
    <div role="row" className="contents">
      <div role="rowheader" className="bg-surface px-2 py-2 text-caption font-semibold text-accent-strong">
        {label}
      </div>
      {days.map((d) => (
        <div key={d.date} role="gridcell" className="min-h-[72px] bg-surface p-1.5">
          {d.day?.meals.map((m, k) =>
            slots.includes(m.slot) ? <MealButton key={k} day={d.day!} idx={k} onOpen={onOpen} active={open === d.day!.refs[k]} /> : null,
          )}
        </div>
      ))}
    </div>
  );
}

function MealButton({ day, idx, onOpen, active, showLabel }: { day: PersistedDay; idx: number; onOpen: (ref: string) => void; active: boolean; showLabel?: boolean }) {
  const m = day.meals[idx];
  return (
    <button
      type="button"
      onClick={() => onOpen(day.refs[idx])}
      aria-pressed={active}
      className={cx(
        "mb-1 w-full rounded-control px-2 py-1.5 text-left transition-colors duration-[var(--dur-fast)]",
        active ? "bg-ink text-bg" : "hover:bg-surface-2",
      )}
    >
      <span className="flex items-center gap-1 text-micro opacity-75">
        {m.time}
        {showLabel && ` · ${m.label}`}
        {m.shared && <Users className="size-3" aria-label="comida del grupo" />}
        {m.locked && <Lock className="size-3" aria-label="bloqueada" />}
        {m.fun && <PartyPopper className="size-3" aria-label="Momento FUN" />}
      </span>
      <span className="line-clamp-3 block text-[13px] font-medium leading-snug">{m.title}</span>
    </button>
  );
}

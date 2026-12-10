import Link from "next/link";
import { CalendarPlus, ChefHat, Dumbbell, Flag, Ruler, ShoppingCart, UtensilsCrossed } from "lucide-react";
import { Card, DemoBadge, PageHeader, SectionTitle, Segmented, cx } from "@/components/ui";
import { DAY_TYPE_LABEL, type DayType } from "@/core/nutrition";
import { TODAY } from "@/mocks/plan";
import { COMPETITION } from "@/mocks/demo";
import { longDate } from "@/lib/format";

// Pantalla 6 — Calendario integrado (entrenamientos, tipo de día, evaluaciones, compras, meal prep)

type Ev = { kind: "entreno" | "eval" | "compras" | "prep" | "competencia"; title: string; time?: string; done?: boolean };

// Patrón semanal recurrente de demostración (RRULE en la versión real).
const PATTERN: { type: DayType; training?: string; time?: string }[] = [
  { type: "descanso" }, // domingo
  { type: "fuerza", training: "Pesas · tren inferior", time: "19:00" },
  { type: "aerobico", training: "Natación · 2.000 m", time: "07:00" },
  { type: "descanso" },
  { type: "fuerza", training: "Pesas · tren superior", time: "19:00" },
  { type: "aerobico", training: "Trote · 10 km", time: "07:00" },
  { type: "prolongado", training: "Ciclismo · 60 km", time: "08:00" },
];

function dayInfo(d: number) {
  const date = new Date(Date.UTC(2026, 11, d));
  const iso = date.toISOString().slice(0, 10);
  const p = PATTERN[date.getUTCDay()];
  const events: Ev[] = [];
  if (p.training) events.push({ kind: "entreno", title: p.training, time: p.time, done: iso < TODAY });
  if (d === 1) events.push({ kind: "eval", title: "Evaluación de bioimpedancia · Templo M", time: "10:00", done: true });
  if (date.getUTCDay() === 6 && d > 10) events.push({ kind: "compras", title: "Compras de la semana", time: "11:00" });
  if (date.getUTCDay() === 0) events.push({ kind: "prep", title: "Meal prep (95 min)", time: "17:00", done: iso < TODAY });
  if (d === 29) events.push({ kind: "eval", title: "Evaluación de bioimpedancia · Templo M", time: "10:00" });
  return { iso, type: p.type, events };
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

export default async function Calendario({ searchParams }: { searchParams: Promise<{ dia?: string }> }) {
  const { dia } = await searchParams;
  const selected = Number((dia ?? TODAY).slice(8)) || 10;
  const info = dayInfo(selected);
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
            const di = dayInfo(d);
            const isSel = d === selected;
            const isToday = di.iso === TODAY;
            return (
              <Link
                key={d}
                href={`/plan/calendario?dia=${di.iso}`}
                className={cx(
                  "mx-auto flex h-12 w-10 flex-col items-center justify-center rounded-xl",
                  isSel ? "bg-ink text-bg" : isToday ? "bg-accent text-accent-ink" : "",
                )}
              >
                <span className="tabular text-[15px] font-medium">{d}</span>
                <span className="mt-0.5 flex gap-0.5">
                  <i className={cx("size-1.5 rounded-full", COLOR[di.type])} />
                  {di.events.some((e) => e.kind !== "entreno") && <i className="size-1.5 rounded-full bg-fat" />}
                </span>
              </Link>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 px-1 text-[11px] text-ink-3">
          {(["descanso", "fuerza", "aerobico", "prolongado"] as DayType[]).map((t) => (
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
        {info.events.length === 0 && <Card className="text-[14px] text-ink-3">Sin entrenamientos ni eventos. Día de descanso.</Card>}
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
                  {e.time} {e.done ? "· realizado" : "· planificado"}
                </p>
              </div>
            </Card>
          );
        })}
        <Link
          href={`/plan?dia=${info.iso >= "2026-12-07" && info.iso <= "2026-12-13" ? info.iso : TODAY}`}
          className="flex items-center gap-3 rounded-3xl bg-accent p-4 text-accent-ink"
        >
          <UtensilsCrossed className="size-5" />
          <span className="flex-1 text-[15px] font-semibold">Ver la nutrición de este día</span>
          <span aria-hidden>→</span>
        </Link>
      </div>

      <SectionTitle>Próximo</SectionTitle>
      <Card className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-2xl bg-fat/15 text-fat">
          <Flag className="size-5" />
        </span>
        <div className="flex-1">
          <p className="text-[15px] font-semibold">{COMPETITION.name}</p>
          <p className="text-[12px] text-ink-3">
            {longDate(COMPETITION.date)} · prioridad {COMPETITION.priority} · carga de carbohidratos el 15 y 16 de enero
          </p>
        </div>
      </Card>

      <button disabled className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line py-3 text-[13px] text-ink-3">
        <CalendarPlus className="size-4" /> Suscribirse desde Google o Apple Calendar (enlace ICS privado, próxima fase)
      </button>
    </main>
  );
}

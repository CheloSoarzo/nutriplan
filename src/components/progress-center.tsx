"use client";

// Centro de progreso (fase D): alimentación, hidratación, entrenamientos y peso por período, con comparación con el
// período anterior. Solo datos registrados por la persona; los días sin registro no cuentan como cero. Sin
// interpretación diagnóstica ni colores de «bien/mal»: las diferencias se muestran en neutro.
import { useEffect, useMemo, useState } from "react";
import { BarChart3, Droplets, Dumbbell, Scale } from "lucide-react";
import { usePrototype } from "./prototype-provider";
import { useToday } from "./use-today";
import { Card, EmptyState, SectionTitle, StatTile, cx } from "./ui";
import { PERIODS, compare, intakeSummary, periodRange, waterSummary, weightTrend, type DayIntake, type DayWater, type Period } from "@/core/progress";
import { shortDate } from "@/lib/format";
import { isIsoDate, daysBetween } from "@/core/dates";

type Series = { intake: DayIntake[]; water: DayWater[] };
const n0 = (n: number | null | undefined) => (n == null ? "—" : Math.round(n).toLocaleString("es-CL"));
const n1 = (n: number) => n.toLocaleString("es-CL", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

async function fetchSeries(from: string, to: string, signal: AbortSignal): Promise<Series> {
  const r = await fetch(`/api/progress?from=${from}&to=${to}`, { signal, cache: "no-store" });
  if (!r.ok) throw new Error(r.status === 403 ? "consent" : "error");
  return r.json();
}

export function ProgressCenter() {
  const today = useToday();
  const { trainings, bodyEvals, measurements } = usePrototype();
  const [period, setPeriod] = useState<Period>("30d");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const customOk = isIsoDate(custom.from) && isIsoDate(custom.to) && daysBetween(custom.from, custom.to) >= 0 && daysBetween(custom.from, custom.to) <= 365;
  const range = useMemo(() => periodRange(period === "personalizado" && !customOk ? "30d" : period, today, customOk ? custom : undefined), [period, today, custom, customOk]);
  const [data, setData] = useState<{ cur: Series; prev: Series } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ac = new AbortController();
    setError(null);
    Promise.all([fetchSeries(range.from, range.to, ac.signal), fetchSeries(range.prev.from, range.prev.to, ac.signal)])
      .then(([cur, prev]) => setData({ cur, prev }))
      .catch((e: Error) => {
        if (e.name !== "AbortError") setError(e.message === "consent" ? "Para ver tu alimentación aquí, activa el consentimiento de datos de salud en Ajustes." : "No pudimos cargar tu progreso. Revisa tu conexión e inténtalo de nuevo.");
      });
    return () => ac.abort();
  }, [range.from, range.to, range.prev.from, range.prev.to]);

  const cur = data ? intakeSummary(data.cur.intake) : null;
  const prev = data ? intakeSummary(data.prev.intake) : null;
  const wCur = data ? waterSummary(data.cur.water) : null;
  const wPrev = data ? waterSummary(data.prev.water) : null;
  const inRange = (d: string, f: string, t: string) => d >= f && d <= t;
  const tCur = trainings.filter((t) => t.done && inRange(t.date, range.from, range.to));
  const tPrev = trainings.filter((t) => t.done && inRange(t.date, range.prev.from, range.prev.to));
  const weights = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of measurements) if (x.weightKg && inRange(x.date, range.from, range.to)) m.set(x.date, x.weightKg);
    for (const e of bodyEvals) if (inRange(e.date, range.from, range.to)) m.set(e.date, e.weightKg);
    return [...m].map(([date, kg]) => ({ date, kg })).sort((a, b) => a.date.localeCompare(b.date));
  }, [measurements, bodyEvals, range.from, range.to]);
  const trend = weightTrend(weights);
  const evals = bodyEvals.filter((e) => inRange(e.date, range.from, range.to));

  const cmp = (a: number | null, b: number | null, da: number, db: number, unit: string) => {
    const c = compare(a, b, da, db, range.days);
    if (!c) return "Sin datos suficientes para comparar con el período anterior";
    const sign = c.diff > 0 ? "+" : c.diff < 0 ? "−" : "±";
    return `${sign}${n0(Math.abs(c.diff))} ${unit} frente al período anterior`;
  };

  return (
    <section aria-labelledby="pc-title" className="mb-2">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="pc-title" className="text-heading font-semibold">Tu alimentación en el tiempo</h2>
        <div role="group" aria-label="Período" className="no-scrollbar -mx-1 flex gap-1 overflow-x-auto px-1">
          {[...PERIODS, { id: "personalizado" as const, label: "Personalizado", days: 0 }].map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={period === p.id}
              onClick={() => setPeriod(p.id)}
              className={cx("h-10 shrink-0 rounded-full border px-3.5 text-[13px] font-semibold", period === p.id ? "border-ink bg-ink text-bg" : "border-line bg-surface text-ink-2 hover:text-ink")}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>
      {period === "personalizado" && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px]">
          <label className="flex items-center gap-2">
            Desde <input type="date" value={custom.from} max={today} onChange={(e) => setCustom({ ...custom, from: e.target.value })} className="h-10 rounded-control border border-line bg-surface px-3" />
          </label>
          <label className="flex items-center gap-2">
            Hasta <input type="date" value={custom.to} max={today} onChange={(e) => setCustom({ ...custom, to: e.target.value })} className="h-10 rounded-control border border-line bg-surface px-3" />
          </label>
          {!customOk && <span className="text-ink-3">Elige un rango de hasta un año (mientras tanto se muestran 30 días).</span>}
        </div>
      )}
      <p className="mt-2 text-caption text-ink-3">
        Del {shortDate(range.from)} al {shortDate(range.to)} · se compara con el {shortDate(range.prev.from)} al {shortDate(range.prev.to)}. Los promedios usan solo los días con registros.
      </p>

      {error && (
        <Card className="mt-3 text-[14px]" role="alert">
          {error}
        </Card>
      )}

      {data && cur && (
        <>
          <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile label="Energía promedio" value={n0(cur.kcal)} unit="kcal/día" hint={cmp(cur.kcal, prev!.kcal, cur.loggedDays, prev!.loggedDays, "kcal")} />
            <StatTile label="Días con registro" value={`${cur.loggedDays}`} unit={`de ${range.days}`} hint="Registrar más días da promedios más representativos" />
            <StatTile label="Hidratación promedio" value={wCur?.ml == null ? "—" : n1(wCur.ml / 1000)} unit="L/día" hint={cmp(wCur?.ml ?? null, wPrev?.ml ?? null, wCur?.loggedDays ?? 0, wPrev?.loggedDays ?? 0, "ml")} />
            <StatTile label="Entrenamientos realizados" value={`${tCur.length}`} hint={`${tPrev.length} en el período anterior`} />
          </div>

          {cur.loggedDays === 0 ? (
            <div className="mt-3">
              <EmptyState icon={BarChart3} title="Aún no hay comidas registradas en este período" text="Cuando registres lo que comes, aquí verás tu energía diaria y la distribución de macronutrientes." />
            </div>
          ) : (
            <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <Card>
                <p className="text-[14px] font-semibold">Energía registrada por día</p>
                <IntakeChart days={data.cur.intake} from={range.from} to={range.to} />
              </Card>
              <Card>
                <p className="text-[14px] font-semibold">Distribución de macronutrientes</p>
                <p className="text-caption text-ink-3">Porcentaje de la energía de los macronutrientes, promedio de los días con registro.</p>
                <MacroSplit d={cur.distribution} g={{ protein: cur.protein, carbs: cur.carbs, fat: cur.fat }} />
                <p className="mt-3 text-micro text-ink-3">
                  {(() => {
                    const c = compare(cur.protein, prev!.protein, cur.loggedDays, prev!.loggedDays, range.days);
                    return c ? `Proteína: ${c.diff >= 0 ? "+" : "−"}${n0(Math.abs(c.diff))} g/día frente al período anterior.` : "Proteína: sin datos suficientes para comparar con el período anterior.";
                  })()}
                </p>
              </Card>
            </div>
          )}
        </>
      )}
      {!data && !error && <p className="mt-4 text-caption text-ink-3" aria-live="polite">Cargando tu progreso…</p>}

      <SectionTitle>Peso y composición en el período</SectionTitle>
      {weights.length === 0 ? (
        <EmptyState icon={Scale} title="Sin mediciones de peso en este período" text="Registra tu peso en Medidas o una bioimpedancia: no estimamos mediciones que no existen." />
      ) : (
        <div className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Card>
            <p className="text-[14px] font-semibold">Peso</p>
            {weights.length > 1 ? <LineChart points={weights} /> : <p className="mt-2 text-[14px]">{n1(weights[0].kg)} kg el {shortDate(weights[0].date)}. Con dos o más mediciones verás la evolución.</p>}
            <p className="mt-2 text-caption text-ink-3">
              {trend
                ? `Tendencia: ${trend.kgPerWeek >= 0 ? "+" : "−"}${n1(Math.abs(trend.kgPerWeek))} kg por semana (${trend.points} mediciones en ${trend.spanDays} días). Es un cálculo, no una evaluación clínica.`
                : "Con 3 o más mediciones en al menos 2 semanas se calcula la tendencia."}
            </p>
          </Card>
          <Card>
            <p className="text-[14px] font-semibold">Composición corporal</p>
            {evals.length ? (
              <dl className="mt-2 space-y-2 text-[14px]">
                {(
                  [
                    ["Grasa corporal", (e: (typeof evals)[number]) => e.fatPct, "%"],
                    ["Masa muscular", (e: (typeof evals)[number]) => e.muscleKg, "kg"],
                  ] as const
                ).map(([label, get, unit]) => (
                  <div key={label} className="flex items-baseline justify-between gap-2">
                    <dt className="text-ink-2">{label}</dt>
                    <dd className="tabular font-semibold">
                      {n1(get(evals[evals.length - 1]))} {unit}
                      {evals.length > 1 && <span className="ml-1 text-caption font-normal text-ink-3">(primera del período: {n1(get(evals[0]))})</span>}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-2 text-caption text-ink-3">Sin bioimpedancias en este período.</p>
            )}
            <p className="mt-3 text-micro text-ink-3">Equipos distintos no se comparan directo. La bioimpedancia varía con la hidratación y la hora.</p>
          </Card>
        </div>
      )}
      <p className="mt-2 flex items-center gap-1.5 text-micro text-ink-3">
        <Droplets className="size-3.5" aria-hidden /> <Dumbbell className="size-3.5" aria-hidden /> Hidratación y entrenamientos solo cuentan lo que registraste en eat4fun.
      </p>
    </section>
  );
}

function IntakeChart({ days, from, to }: { days: DayIntake[]; from: string; to: string }) {
  const n = daysBetween(from, to) + 1;
  const W = 640;
  const H = 180;
  const pad = { l: 40, r: 8, t: 10, b: 22 };
  const max = Math.max(1, ...days.map((d) => d.kcal));
  const top = Math.ceil(max / 500) * 500;
  const bw = (W - pad.l - pad.r) / n;
  const x = (date: string) => pad.l + daysBetween(from, date) * bw;
  const y = (v: number) => pad.t + (1 - v / top) * (H - pad.t - pad.b);
  const avg = days.reduce((a, d) => a + d.kcal, 0) / days.length;
  return (
    <figure className="mt-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Energía registrada: ${days.length} días con registro, promedio ${n0(avg)} kcal por día, máximo ${n0(max)} kcal.`}>
        {[0, top / 2, top].map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="stroke-line" strokeDasharray="3 3" />
            <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" className="fill-ink-3 text-[10px]">
              {n0(t)}
            </text>
          </g>
        ))}
        {days.map((d) => (
          <rect key={d.date} x={x(d.date) + bw * 0.15} y={y(d.kcal)} width={Math.max(1, bw * 0.7)} height={y(0) - y(d.kcal)} rx={Math.min(3, bw * 0.3)} className="fill-accent-strong">
            <title>{`${shortDate(d.date)}: ${n0(d.kcal)} kcal`}</title>
          </rect>
        ))}
        <text x={pad.l} y={H - 6} className="fill-ink-3 text-[10px]">
          {shortDate(from)}
        </text>
        <text x={W - pad.r} y={H - 6} textAnchor="end" className="fill-ink-3 text-[10px]">
          {shortDate(to)}
        </text>
      </svg>
      <details className="mt-1 text-caption text-ink-3">
        <summary className="cursor-pointer">Ver los datos en tabla</summary>
        <table className="tabular mt-2 w-full text-left">
          <thead>
            <tr>
              <th className="py-1 font-medium">Fecha</th>
              <th className="py-1 text-right font-medium">kcal</th>
              <th className="py-1 text-right font-medium">Comidas</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.date} className="border-t border-line">
                <td className="py-1">{shortDate(d.date)}</td>
                <td className="py-1 text-right">{n0(d.kcal)}</td>
                <td className="py-1 text-right">{d.meals}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

function MacroSplit({ d, g }: { d: { protein: number | null; carbs: number | null; fat: number | null }; g: { protein: number | null; carbs: number | null; fat: number | null } }) {
  const rows = [
    { k: "protein" as const, label: "Proteína", color: "bg-protein" },
    { k: "carbs" as const, label: "Carbohidratos", color: "bg-carbs" },
    { k: "fat" as const, label: "Grasas", color: "bg-fat" },
  ];
  return (
    <div className="mt-3">
      <div className="flex h-3 overflow-hidden rounded-full bg-surface-2" aria-hidden>
        {rows.map((r) => (
          <div key={r.k} className={r.color} style={{ width: `${d[r.k] ?? 0}%` }} />
        ))}
      </div>
      <ul className="mt-3 space-y-1.5 text-[14px]">
        {rows.map((r) => (
          <li key={r.k} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <i className={cx("size-2.5 rounded-full", r.color)} aria-hidden />
              {r.label}
            </span>
            <span className="tabular font-semibold">
              {d[r.k] ?? "—"} % <span className="font-normal text-ink-3">· {n0(g[r.k])} g/día</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function LineChart({ points }: { points: { date: string; kg: number }[] }) {
  const W = 640;
  const H = 160;
  const pad = { l: 40, r: 12, t: 10, b: 22 };
  const vals = points.map((p) => p.kg);
  const min = Math.floor(Math.min(...vals) - 0.5);
  const max = Math.ceil(Math.max(...vals) + 0.5);
  const span = Math.max(1, daysBetween(points[0].date, points[points.length - 1].date));
  const x = (d: string) => pad.l + (daysBetween(points[0].date, d) / span) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + ((max - v) * (H - pad.t - pad.b)) / (max - min);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" role="img" aria-label={`Peso: ${points.length} mediciones, de ${n1(vals[0])} a ${n1(vals[vals.length - 1])} kg.`}>
      {[min, (min + max) / 2, max].map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="stroke-line" strokeDasharray="3 3" />
          <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" className="fill-ink-3 text-[10px]">
            {t.toLocaleString("es-CL")}
          </text>
        </g>
      ))}
      <path d={points.map((p, i) => `${i ? "L" : "M"}${x(p.date)} ${y(p.kg)}`).join(" ")} fill="none" className="stroke-accent-strong" strokeWidth="2.5" strokeLinejoin="round" />
      {points.map((p) => (
        <circle key={p.date} cx={x(p.date)} cy={y(p.kg)} r="3.5" className="fill-surface stroke-accent-strong" strokeWidth="2">
          <title>{`${shortDate(p.date)}: ${n1(p.kg)} kg`}</title>
        </circle>
      ))}
      <text x={pad.l} y={H - 6} className="fill-ink-3 text-[10px]">
        {shortDate(points[0].date)}
      </text>
      <text x={W - pad.r} y={H - 6} textAnchor="end" className="fill-ink-3 text-[10px]">
        {shortDate(points[points.length - 1].date)}
      </text>
    </svg>
  );
}

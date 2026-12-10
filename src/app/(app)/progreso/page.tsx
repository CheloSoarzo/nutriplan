"use client";

import Link from "next/link";
import { CalendarClock, ChevronRight, Plus, Ruler, ShieldCheck, TrendingDown, TrendingUp } from "lucide-react";
import { usePrototype } from "@/components/prototype-provider";
import { Card, DemoBadge, LinkButton, PageHeader, SectionTitle, cx } from "@/components/ui";
import { InsightList } from "@/components/insights";
import { interpretEval } from "@/core/body";
import { ADHERENCE, NEXT_EVAL, WEIGHT_LOG } from "@/mocks/demo";
import { longDate, shortDate } from "@/lib/format";

// Pantalla 13 — Progreso y composición corporal
export default function Progreso() {
  const { bodyEvals, measurements } = usePrototype();
  const first = bodyEvals[0];
  const last = bodyEvals[bodyEvals.length - 1];
  const prev = bodyEvals.length > 1 ? bodyEvals[bodyEvals.length - 2] : undefined;
  const since = `desde el ${shortDate(first.date)}`;
  const lastM = measurements[measurements.length - 1];
  const fmt = (n: number, d = 1) => n.toLocaleString("es-CL", { minimumFractionDigits: d, maximumFractionDigits: d });
  const delta = (a: number, b: number, d = 1) => `${b - a > 0 ? "+" : "−"}${fmt(Math.abs(b - a), d)}`;

  const metrics = [
    { label: "Grasa corporal", value: `${fmt(last.fatPct)} %`, d: delta(first.fatPct, last.fatPct), good: last.fatPct < first.fatPct, down: true },
    { label: "Masa muscular", value: `${fmt(last.muscleKg)} kg`, d: delta(first.muscleKg, last.muscleKg), good: last.muscleKg > first.muscleKg, down: false },
    { label: "Peso", value: `${fmt(last.weightKg)} kg`, d: delta(first.weightKg, last.weightKg), good: true, down: true },
    { label: "Grasa visceral", value: `${last.visceral}`, d: delta(first.visceral, last.visceral, 0), good: last.visceral < first.visceral, down: true },
  ];

  return (
    <main>
      <PageHeader title="Progreso" subtitle="Últimos 3 meses" right={<DemoBadge />} />

      <div className="grid grid-cols-2 gap-3">
        {metrics.map((m) => (
          <Card key={m.label} className="py-3.5">
            <p className="text-[12px] text-ink-3">{m.label}</p>
            <p className="tabular mt-1 text-[24px] font-semibold leading-none">{m.value}</p>
            <p className={cx("tabular mt-1.5 inline-flex items-center gap-1 text-[12px] font-semibold", m.good ? "text-ok" : "text-ink-2")}>
              {m.down ? <TrendingDown className="size-3.5" /> : <TrendingUp className="size-3.5" />}
              {m.d} {since}
            </p>
          </Card>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <LinkButton href="/progreso/inbody">
          <Plus className="size-5" /> Bioimpedancia
        </LinkButton>
        <LinkButton href="/medidas" variant="secondary">
          <Ruler className="size-5" /> Medidas
        </LinkButton>
      </div>

      <SectionTitle>Lectura de tu última evaluación</SectionTitle>
      <Card>
        <p className="mb-2 text-[12px] text-ink-3">
          {shortDate(last.date)}
          {prev ? ` comparada con ${shortDate(prev.date)}` : ""}
        </p>
        <InsightList items={interpretEval(last, prev)} />
      </Card>

      <SectionTitle>Peso semanal</SectionTitle>
      <Card>
        <WeightChart />
      </Card>

      <SectionTitle>Evaluaciones de bioimpedancia</SectionTitle>
      <Card className="overflow-x-auto p-0">
        <table className="tabular w-full text-[13px]">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wide text-ink-3">
              <th className="px-4 py-2.5 font-medium">Fecha</th>
              <th className="px-2 py-2.5 text-right font-medium">Peso</th>
              <th className="px-2 py-2.5 text-right font-medium">Grasa</th>
              <th className="px-2 py-2.5 text-right font-medium">Músculo</th>
              <th className="px-4 py-2.5 text-right font-medium">Visc.</th>
            </tr>
          </thead>
          <tbody>
            {[...bodyEvals].reverse().map((e, i) => (
              <tr key={e.date} className={cx("border-t border-line", i === 0 && "font-semibold")}>
                <td className="px-4 py-2.5">{shortDate(e.date)}</td>
                <td className="px-2 py-2.5 text-right">{fmt(e.weightKg)}</td>
                <td className="px-2 py-2.5 text-right">{fmt(e.fatPct)} %</td>
                <td className="px-2 py-2.5 text-right">{fmt(e.muscleKg)}</td>
                <td className="px-4 py-2.5 text-right">{e.visceral}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <p className="mt-2 px-1 text-[12px] text-ink-3">
        La bioimpedancia varía con la hidratación y la hora: compara evaluaciones hechas en condiciones parecidas.
      </p>

      <Link href="/medidas" className="mt-3 block">
        <Card className="flex items-center gap-3">
          <Ruler className="size-5 shrink-0 text-ink-2" />
          <div className="flex-1">
            <p className="text-[15px] font-semibold">Medidas antropométricas</p>
            <p className="text-[12px] text-ink-3">
              {lastM ? `Última: ${shortDate(lastM.date)}${lastM.waistCm ? ` · cintura ${lastM.waistCm.toLocaleString("es-CL")} cm` : ""}` : "Aún sin medidas"}
            </p>
          </div>
          <ChevronRight className="size-4 text-ink-3" />
        </Card>
      </Link>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <Card>
          <p className="text-[12px] text-ink-3">Adherencia semanal</p>
          <p className="tabular mt-1 text-[24px] font-semibold">{ADHERENCE.week} %</p>
          <p className="text-[12px] text-ink-3">
            {ADHERENCE.mealsLogged} de {ADHERENCE.mealsPlanned} comidas
          </p>
        </Card>
        <Card>
          <p className="flex items-center gap-1 text-[12px] text-ink-3">
            <CalendarClock className="size-3.5" /> Próxima evaluación
          </p>
          <p className="mt-1 text-[18px] font-semibold">{longDate(NEXT_EVAL.date)}</p>
          <p className="text-[12px] text-ink-3">
            {NEXT_EVAL.place} · {NEXT_EVAL.time}
          </p>
        </Card>
      </div>

      <Card className="mt-3 flex items-start gap-3">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-ok" />
        <div className="text-[13px]">
          <p className="font-semibold">Templo M puede cargar y ver tus evaluaciones</p>
          <p className="text-ink-3">Autorizado el 2 de septiembre. No ve tus comidas, fotos, conversaciones ni anamnesis.</p>
          <button className="-ml-1 mt-0.5 h-11 px-1 font-semibold text-danger">Revocar acceso</button>
        </div>
      </Card>
    </main>
  );
}

function WeightChart() {
  const W = 320;
  const H = 120;
  const pad = { l: 34, r: 10, t: 10, b: 22 };
  const vals = WEIGHT_LOG.map((w) => w.kg);
  const min = Math.floor(Math.min(...vals) - 0.5);
  const max = Math.ceil(Math.max(...vals) + 0.5);
  const x = (i: number) => pad.l + (i * (W - pad.l - pad.r)) / (WEIGHT_LOG.length - 1);
  const y = (v: number) => pad.t + ((max - v) * (H - pad.t - pad.b)) / (max - min);
  const path = WEIGHT_LOG.map((w, i) => `${i ? "L" : "M"}${x(i)} ${y(w.kg)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Peso de ${vals[0]} a ${vals[vals.length - 1]} kg en 5 semanas`}>
      {[min, (min + max) / 2, max].map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="stroke-line" strokeDasharray="3 3" />
          <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" className="fill-ink-3 text-[10px]">
            {t.toLocaleString("es-CL")}
          </text>
        </g>
      ))}
      <path d={path} fill="none" className="stroke-accent-strong" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      {WEIGHT_LOG.map((w, i) => (
        <g key={w.date}>
          <circle cx={x(i)} cy={y(w.kg)} r="3.5" className="fill-surface stroke-accent-strong" strokeWidth="2" />
          <text x={x(i)} y={H - 6} textAnchor="middle" className="fill-ink-3 text-[10px]">
            {shortDate(w.date)}
          </text>
        </g>
      ))}
    </svg>
  );
}

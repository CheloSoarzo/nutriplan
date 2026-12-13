"use client";

import { useToday } from "@/components/use-today";
import { useState } from "react";
import { Check, Info } from "lucide-react";
import { usePrototype } from "@/components/prototype-provider";
import { Button, Card, PageHeader, SectionTitle, cx } from "@/components/ui";
import { MEASURE_FIELDS, anthropometricIndicators, type Measurement } from "@/core/body";

import { shortDate } from "@/lib/format";

const fmt = (n: number) => n.toLocaleString("es-CL", { maximumFractionDigits: 1 });

// Medidas antropométricas del perfil: registro, indicadores derivados e historial
export default function Medidas() {
  const TODAY = useToday();
  const { measurements, addMeasurement } = usePrototype();
  const last = measurements[measurements.length - 1];
  const first = measurements[0];
  const [date, setDate] = useState(TODAY);
  const [values, setValues] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);

  const draft: Measurement = { date };
  for (const f of MEASURE_FIELDS) {
    const v = Number((values[f.key] ?? "").replace(",", "."));
    if (values[f.key] && Number.isFinite(v) && v >= f.min && v <= f.max) draft[f.key] = v;
  }
  // La estatura casi no cambia: si no la escribes, se usa la última registrada para los indicadores.
  const withHeight: Measurement = { ...draft, heightCm: draft.heightCm ?? last?.heightCm };
  const invalid = MEASURE_FIELDS.filter((f) => values[f.key] && draft[f.key] === undefined);
  const filled = MEASURE_FIELDS.some((f) => draft[f.key] !== undefined);
  const indicators = anthropometricIndicators(filled ? withHeight : (last ?? { date }));

  return (
    <main>
      <PageHeader title="Medidas" subtitle="Perfil · antropometría" back="/ajustes" />

      <SectionTitle>Indicadores {filled ? "con lo que estás escribiendo" : last ? `al ${shortDate(last.date)}` : ""}</SectionTitle>
      {indicators.length ? (
        <div className="grid grid-cols-3 gap-2" data-testid="indicators">
          {indicators.map((i) => (
            <Card key={i.label} className="px-3 py-3">
              <p className="text-[11px] text-ink-3">{i.label}</p>
              <p className={cx("tabular mt-0.5 text-[22px] font-semibold", i.tone === "atencion" && "text-carbs")}>{i.value}</p>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="text-[14px] text-ink-3">Agrega peso, estatura y cintura para ver tus indicadores.</Card>
      )}
      {indicators.length > 0 && (
        <ul className="mt-2 space-y-1 px-1 text-[12px] text-ink-3">
          {indicators.map((i) => (
            <li key={i.label}>
              <span className="font-semibold text-ink-2">{i.label}:</span> {i.note}
            </li>
          ))}
        </ul>
      )}

      <SectionTitle>Nueva medición</SectionTitle>
      <Card className="divide-y divide-line p-0">
        <label className="flex items-center gap-3 px-4 py-3">
          <span className="flex-1 text-[15px]">Fecha</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-11 rounded-lg bg-surface-2 px-2 text-[14px]" />
        </label>
        {MEASURE_FIELDS.map((f) => {
          const bad = invalid.includes(f);
          return (
            <label key={f.key} className="flex items-center gap-3 px-4 py-3">
              <span className="flex-1">
                <span className="block text-[15px]">{f.label}</span>
                {bad ? (
                  <span className="text-[11px] font-semibold text-danger">
                    Entre {f.min} y {f.max} {f.unit}
                  </span>
                ) : last?.[f.key] !== undefined ? (
                  <span className="text-[11px] text-ink-3">
                    Última: {fmt(last[f.key] as number)} {f.unit}
                  </span>
                ) : null}
              </span>
              <input
                inputMode="decimal"
                aria-label={f.label}
                placeholder="—"
                value={values[f.key] ?? ""}
                onChange={(e) => {
                  setSaved(false);
                  setValues({ ...values, [f.key]: e.target.value });
                }}
                className={cx("tabular w-20 h-11 rounded-lg bg-surface-2 px-2 text-right text-[15px] font-semibold", bad && "ring-2 ring-danger")}
              />
              <span className="w-6 text-[12px] text-ink-3">{f.unit}</span>
            </label>
          );
        })}
      </Card>
      <p className="mt-2 flex gap-1.5 px-1 text-[12px] text-ink-3">
        <Info className="mt-0.5 size-3.5 shrink-0" />
        Mide en ayunas, con cinta flexible y sin apretar. Cintura a la altura del ombligo, cadera en la parte más ancha. No necesitas llenar todo.
      </p>
      <Button
        className="mt-3 w-full"
        disabled={!filled || invalid.length > 0}
        onClick={() => {
          addMeasurement(draft);
          setValues({});
          setSaved(true);
        }}
      >
        {saved ? (
          <>
            <Check className="size-5" /> Medidas guardadas
          </>
        ) : (
          "Guardar medidas"
        )}
      </Button>

      {measurements.length > 0 && (
        <>
          <SectionTitle>Historial</SectionTitle>
          <Card className="overflow-x-auto p-0">
            <table className="tabular w-full text-[13px]" data-testid="measure-history">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-ink-3">
                  <th className="px-4 py-2.5 font-medium">Fecha</th>
                  <th className="px-2 py-2.5 text-right font-medium">Peso</th>
                  <th className="px-2 py-2.5 text-right font-medium">Cintura</th>
                  <th className="px-2 py-2.5 text-right font-medium">Cadera</th>
                  <th className="px-4 py-2.5 text-right font-medium">Brazo</th>
                </tr>
              </thead>
              <tbody>
                {[...measurements].reverse().map((m, i) => (
                  <tr key={m.date} className={cx("border-t border-line", i === 0 && "font-semibold")}>
                    <td className="px-4 py-2.5">{shortDate(m.date)}</td>
                    <td className="px-2 py-2.5 text-right">{m.weightKg ? fmt(m.weightKg) : "—"}</td>
                    <td className="px-2 py-2.5 text-right">{m.waistCm ? fmt(m.waistCm) : "—"}</td>
                    <td className="px-2 py-2.5 text-right">{m.hipCm ? fmt(m.hipCm) : "—"}</td>
                    <td className="px-4 py-2.5 text-right">{m.armCm ? fmt(m.armCm) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          {first && last && first !== last && first.waistCm && last.waistCm && (
            <p className="mt-2 px-1 text-[12px] text-ink-3">
              Cintura {last.waistCm - first.waistCm < 0 ? "−" : "+"}
              {fmt(Math.abs(last.waistCm - first.waistCm))} cm desde el {shortDate(first.date)}.
            </p>
          )}
        </>
      )}
    </main>
  );
}

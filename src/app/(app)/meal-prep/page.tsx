"use client";

// Meal prep inteligente (C3): días y tiempo de cocina, cuántas preparaciones, congelar o no, cocinar a diario.
// El servidor consolida tareas y asigna cada preparación a los días en que se come, con conservación de referencia.
// Determinista, sin IA. Se puede guardar e imprimir.
import { useEffect, useState } from "react";
import Link from "next/link";
import { Download, Loader2, ShoppingCart } from "lucide-react";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import { Choice, ErrorNote, Saved, usePlanWeek } from "@/components/real-life";
import { mealPrep, type PrepResult } from "@/components/real-life-client";
import { addDays } from "@/core/dates";
import { prepItemText } from "@/core/meal-prep";

const MINUTES = [60, 90, 120, 180];
const dayLabel = (d: string, today: string) => (d === today ? "Hoy" : d === addDays(today, 1) ? "Mañana" : new Date(`${d}T12:00:00`).toLocaleDateString("es-CL", { weekday: "short", day: "numeric" }));

export default function MealPrep() {
  const { today, days, planId, error: weekError } = usePlanWeek(7);
  const [cook, setCook] = useState<string[]>([]);
  const [minutes, setMinutes] = useState(120);
  const [maxPreps, setMaxPreps] = useState(4);
  const [freeze, setFreeze] = useState(true);
  const [daily, setDaily] = useState(false);
  const [res, setRes] = useState<PrepResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (days?.length && !cook.length) setCook([days[0].date, ...(days[3] ? [days[3].date] : [])]);
  }, [days, cook.length]);

  const body = { plan: planId, cookDays: cook, minutes, maxPreps, freeze, daily };
  const key = JSON.stringify(body);
  useEffect(() => {
    if (!planId || !cook.length) return;
    let alive = true;
    setLoading(true);
    setSaved(null);
    void mealPrep(JSON.parse(key)).then((r) => {
      if (!alive) return;
      setLoading(false);
      if (r.ok) {
        setRes(r);
        setError(null);
      } else setError(r.error);
    });
    return () => {
      alive = false;
    };
  }, [key, planId, cook.length]);

  const save = async () => {
    const r = await mealPrep(body, true);
    if (!r.ok) return setError(r.error);
    setRes(r);
    setSaved(r.id);
  };

  return (
    <div>
      <PageHeader title="Meal prep" back="/vida-real" />
      {weekError && <ErrorNote>{weekError}</ErrorNote>}
      {days && !days.length && (
        <p className="rounded-2xl bg-surface-2 p-3 text-[14px] text-ink-2">
          Primero crea una minuta: el meal prep se arma con tus comidas reales. <Link href="/plan/generar" className="font-semibold text-accent-strong">Crear minuta</Link>
        </p>
      )}
      {days && days.length > 0 && (
        <>
          <SectionTitle>¿Qué días puedes cocinar?</SectionTitle>
          <div className="flex flex-wrap gap-2">
            {days.map((d) => (
              <Choice key={d.date} on={cook.includes(d.date)} onClick={() => setCook((c) => (c.includes(d.date) ? c.filter((x) => x !== d.date) : [...c, d.date].sort()))} testId={`cocina-${d.date}`}>
                {dayLabel(d.date, today)}
              </Choice>
            ))}
          </div>
          <SectionTitle>Tiempo por sesión</SectionTitle>
          <div className="grid grid-cols-4 gap-2">
            {MINUTES.map((m) => (
              <Choice key={m} on={minutes === m} onClick={() => setMinutes(m)}>
                {m < 120 ? `${m} min` : `${m / 60} h`}
              </Choice>
            ))}
          </div>
          <SectionTitle>Preparaciones por sesión</SectionTitle>
          <div className="grid grid-cols-5 gap-2">
            {[2, 3, 4, 5, 6].map((n) => (
              <Choice key={n} on={maxPreps === n} onClick={() => setMaxPreps(n)}>
                {n}
              </Choice>
            ))}
          </div>
          <div className="mt-3 space-y-1">
            <label className="flex min-h-11 items-center gap-2 text-[14px]">
              <input type="checkbox" checked={freeze} onChange={(e) => setFreeze(e.target.checked)} className="size-5" /> Acepto congelar porciones
            </label>
            <label className="flex min-h-11 items-center gap-2 text-[14px]">
              <input type="checkbox" checked={daily} onChange={(e) => setDaily(e.target.checked)} className="size-5" /> Prefiero cocinar a diario lo rápido
            </label>
          </div>
        </>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}
      {loading && !res && <p className="mt-4 flex items-center gap-2 text-[14px] text-ink-3"><Loader2 className="size-4 animate-spin" /> Organizando tu cocina…</p>}
      {res && (
        <div className={loading ? "opacity-60" : ""}>
          {res.result.sessions.length === 0 && <p className="mt-4 rounded-2xl bg-surface-2 p-3 text-[14px] text-ink-2">Con esos días y tiempos no hay preparaciones que convenga adelantar. Prueba con otro día de cocina o más tiempo.</p>}
          {res.result.sessions.map((s) => (
            <div key={s.date} data-testid="sesion-prep">
              <SectionTitle>
                {dayLabel(s.date, today)} · ≈ {s.minutes} min activos
              </SectionTitle>
              <Card className="py-3">
                <ol className="space-y-2">
                  {s.tasks.map((t) => (
                    <li key={t.kind} className="text-[14px]">
                      <p className="font-semibold">
                        {t.label} <span className="font-normal text-ink-3">· {t.minutes} min</span>
                      </p>
                      {t.items.length > 0 && <p className="text-ink-2">{t.items.map(prepItemText).join(", ")}</p>}
                      {t.note && <p className="text-[12px] text-ink-3">{t.note}</p>}
                    </li>
                  ))}
                </ol>
              </Card>
              <div className="mt-2 space-y-1.5">
                {s.preparations.map((p) => (
                  <Card key={p.recipeId} className="px-3 py-2">
                    <p className="text-[15px] font-semibold">
                      {p.title} · {p.portions} {p.portions === 1 ? "porción" : "porciones"}
                    </p>
                    <ul className="text-[13px] text-ink-2">
                      {p.uses.map((u) => (
                        <li key={u.date + u.label}>
                          {dayLabel(u.date, today)} · {u.label} · {u.storage === "congelador" ? `congelador (descongelar el ${dayLabel(u.thawOn!, today).toLowerCase()} en el refrigerador)` : "refrigerador"}
                        </li>
                      ))}
                    </ul>
                  </Card>
                ))}
              </div>
            </div>
          ))}
          {res.result.sameDay.length > 0 && (
            <>
              <SectionTitle>Se cocinan el mismo día</SectionTitle>
              <ul className="space-y-1 px-1 text-[13px] text-ink-2">
                {res.result.sameDay.map((x) => (
                  <li key={x.date + x.label}>
                    {dayLabel(x.date, today)} · {x.label}: {x.title}. <span className="text-ink-3">{x.reason}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <SectionTitle>Conservación</SectionTitle>
          <ul className="space-y-1 px-1 text-[12px] text-ink-3">
            {res.result.storage.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button onClick={save} disabled={loading} className="h-12 rounded-2xl bg-accent disabled:opacity-50 text-[15px] font-semibold text-accent-ink" data-testid="guardar-prep">
              Guardar
            </button>
            <a
              href={`/api/meal-prep/pdf?${new URLSearchParams({ plan: res.planId, dias: cook.join(","), minutos: String(minutes), max: String(maxPreps), congelar: freeze ? "1" : "0", diario: daily ? "1" : "0" })}`}
              className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-line bg-surface text-[15px] font-semibold"
              data-testid="pdf-prep"
            >
              <Download className="size-4" /> PDF
            </a>
          </div>
          {saved && <Saved>Meal prep guardado.</Saved>}
          <Link href="/compras" className="mt-3 flex min-h-11 items-center gap-2 rounded-2xl border border-line bg-surface px-4 py-3 text-[14px] font-semibold">
            <ShoppingCart className="size-4" /> Ver lista de compras
          </Link>
        </div>
      )}
    </div>
  );
}

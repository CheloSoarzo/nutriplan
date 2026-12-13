// Piezas compartidas del Modo vida real (fase C3): la semana de la minuta, el selector de comidas y la hoja de
// confirmación. Todo cambio se calcula primero en el servidor (vista previa) y solo se guarda al confirmar.
"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { addDays } from "@/core/dates";
import { formatNumber } from "@/core/nutrition";
import { useToday } from "./use-today";
import { usePrototype } from "./prototype-provider";
import { applyOp, fetchPlanDays, PLANS_CHANGED, previewOp, type OpBody, type PersistedDay, type PlanDayOut } from "./plan-client";
import { cx } from "./ui";

export function usePlanWeek(span = 7) {
  const today = useToday();
  const [days, setDays] = useState<PersistedDay[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await fetchPlanDays(today, addDays(today, span - 1));
    if (r.ok) {
      setDays(r.days);
      setError(null);
    } else setError(r.error);
  }, [today, span]);
  useEffect(() => {
    void load();
    const on = () => void load();
    window.addEventListener(PLANS_CHANGED, on);
    return () => window.removeEventListener(PLANS_CHANGED, on);
  }, [load]);
  return { today, days, error, reload: load, planId: days?.[0]?.planId ?? null, version: days?.[0]?.version ?? null };
}

export type MealPick = { date: string; idx: number; ref: string; title: string; label: string; kcal: number; planId: string; version: number; locked: boolean };

export function picksOf(days: PersistedDay[] | null): MealPick[] {
  return (days ?? []).flatMap((d) =>
    d.meals.map((m, i) => ({ date: d.date, idx: m.idx, ref: d.refs[i], title: m.title, label: m.label, kcal: m.totals.kcal, planId: d.planId, version: d.version, locked: m.locked })),
  );
}

const dayName = (d: PersistedDay, today: string) => (d.date === today ? "Hoy" : d.date === addDays(today, 1) ? "Mañana" : `${d.weekday} ${Number(d.date.slice(8))}`);

/** Elegir una o varias comidas pendientes de la minuta (desde hoy). */
export function MealPicker({
  days,
  selected,
  onToggle,
  multiple = false,
  filter,
}: {
  days: PersistedDay[] | null;
  selected: string[];
  onToggle: (p: MealPick) => void;
  multiple?: boolean;
  filter?: (p: MealPick) => boolean;
}) {
  const today = useToday();
  if (!days) return <p className="flex items-center gap-2 py-3 text-[14px] text-ink-3"><Loader2 className="size-4 animate-spin" /> Cargando tu minuta…</p>;
  if (!days.length)
    return (
      <p className="rounded-2xl bg-surface-2 p-3 text-[14px] text-ink-2">
        Aún no tienes una minuta para estos días. <Link href="/plan/generar" className="font-semibold text-accent-strong">Crear minuta</Link>
      </p>
    );
  return (
    <div className="space-y-3" role={multiple ? "group" : "radiogroup"} aria-label="Comidas de tu minuta">
      {days.map((d) => {
        const picks = picksOf([d]).filter((p) => !filter || filter(p));
        if (!picks.length) return null;
        return (
          <div key={d.date} className="min-w-0">
            <p className="mb-1 text-[13px] font-semibold text-ink-3">{dayName(d, today)}</p>
            <div className="grid grid-cols-1 gap-1.5">
              {picks.map((p) => {
                const on = selected.includes(p.ref);
                return (
                  <button
                    key={p.ref}
                    type="button"
                    role={multiple ? "checkbox" : "radio"}
                    aria-checked={on}
                    onClick={() => onToggle(p)}
                    className={cx("flex min-h-11 w-full min-w-0 items-center gap-2 overflow-hidden rounded-xl border px-3 py-2 text-left text-[14px]", on ? "border-accent bg-accent/10" : "border-line bg-surface")}
                  >
                    <span className="w-20 shrink-0 text-[12px] font-semibold text-ink-3">{p.label}</span>
                    <span className="min-w-0 flex-1 truncate">{p.title}</span>
                    <span className="tabular shrink-0 text-[12px] text-ink-3">{formatNumber(p.kcal)} kcal</span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

type Preview = { before: PlanDayOut[]; after: PlanDayOut[]; changes: string[] };

/**
 * Hoja de confirmación: pide la vista previa al servidor, muestra el efecto en cada día afectado y guarda solo
 * cuando la persona confirma. Ante un conflicto de versión avisa y recarga.
 */
export function ChangeSheet({
  planId,
  version,
  body,
  label,
  children,
  confirmLabel = "Confirmar cambio",
  onClose,
  onDone,
}: {
  planId: string;
  version: number;
  body: Omit<OpBody, "baseVersion">;
  label: string;
  children?: React.ReactNode;
  confirmLabel?: string;
  onClose: () => void;
  onDone: (version: number) => void;
}) {
  const { reloadPlans } = usePrototype();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const key = JSON.stringify(body);
  useEffect(() => {
    let alive = true;
    setPreview(null);
    setError(null);
    void previewOp(planId, { ...(JSON.parse(key) as OpBody), baseVersion: version }).then((r) => {
      if (!alive) return;
      if (r.ok) setPreview(r.preview);
      else setError(r.status === 409 ? "Tu minuta cambió en otro dispositivo o esa comida ya está registrada. Revisa y vuelve a intentarlo." : r.problems?.length ? `${r.error} ${r.problems.join("; ")}` : r.error);
    });
    return () => {
      alive = false;
    };
  }, [planId, version, key]);

  const confirm = async () => {
    setSaving(true);
    const r = await applyOp(planId, { ...(body as OpBody), baseVersion: version });
    setSaving(false);
    if (!r.ok) {
      setError(r.status === 409 ? "Tu minuta cambió en otro dispositivo. Revisa la versión actual." : r.error);
      if (r.status === 409) void reloadPlans();
      return;
    }
    await reloadPlans();
    onDone(r.plan.version);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end bg-black/30" onClick={onClose}>
      <div
        className="mx-auto max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-line bg-bg p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-label="Revisa el cambio"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <p className="text-[17px] font-semibold">{label}</p>
          <button onClick={onClose} aria-label="Cancelar" className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-2">
            <X className="size-4" />
          </button>
        </div>
        {children}
        {error && (
          <p className="mt-3 rounded-2xl bg-surface-2 p-3 text-[13px] text-danger" role="alert">
            {error}
          </p>
        )}
        {!preview && !error && (
          <p className="mt-3 flex items-center gap-2 text-[14px] text-ink-3">
            <Loader2 className="size-4 animate-spin" /> Calculando el efecto en tu minuta…
          </p>
        )}
        {preview && (
          <>
            <ul className="mt-2 space-y-0.5 text-[14px] text-ink-2">
              {preview.changes.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
            <div className="mt-2 space-y-1">
              {preview.after.map((a) => {
                const b = preview.before.find((x) => x.date === a.date);
                return (
                  <p key={a.date} className="text-[13px] text-ink-3" data-testid="efecto-dia">
                    {a.weekday} {Number(a.date.slice(8))}: {b ? `${formatNumber(b.totals.kcal)} → ` : ""}
                    <b className="text-ink">{formatNumber(a.totals.kcal)} kcal</b> de {formatNumber(a.target.kcal)}
                    {b && b.target.kcal !== a.target.kcal ? ` (tu objetivo pasa de ${formatNumber(b.target.kcal)})` : ""} ·{" "}
                    {a.status === "ok" ? "dentro del rango" : a.notices.join(" ") || "fuera del rango habitual (es información, no una falta)"}
                  </p>
                );
              })}
            </div>
            <p className="mt-2 text-[12px] text-ink-3">Lo que ya registraste en tu diario no cambia.</p>
            <button onClick={confirm} disabled={saving} className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-accent text-[15px] font-semibold text-accent-ink disabled:opacity-50">
              {saving && <Loader2 className="size-4 animate-spin" />} {confirmLabel}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** Botón de opción (chips grandes, accesibles). */
export function Choice({ on, onClick, children, testId }: { on: boolean; onClick: () => void; children: React.ReactNode; testId?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      data-testid={testId}
      onClick={onClick}
      className={cx("min-h-11 rounded-xl border px-3 py-2 text-left text-[14px] font-semibold", on ? "border-accent bg-accent/15 text-ink" : "border-line bg-surface text-ink-2")}
    >
      {children}
    </button>
  );
}

export function Saved({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-3 rounded-2xl bg-accent/15 p-3 text-[14px] font-medium" role="status">
      {children}
    </p>
  );
}

export function ErrorNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-3 rounded-2xl bg-surface-2 p-3 text-[13px] text-danger" role="alert">
      {children}
    </p>
  );
}

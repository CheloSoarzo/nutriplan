"use client";

// Edición de una comida de una minuta guardada (fase C2): cambiar el plato, un ingrediente, la porción o la hora,
// bloquearla y regenerar el día. Cada cambio muestra primero su efecto (vista previa del servidor) y se guarda solo
// al confirmar. Lo bloqueado no se toca al regenerar. El diario nunca se modifica desde aquí.
import { useEffect, useRef, useState } from "react";
import { TimeInput24 } from "@/components/time-input";
import { useRouter } from "next/navigation";
import { Clock, Loader2, Lock, LockOpen, Minus, Plus, RefreshCw, Timer, X } from "lucide-react";
import { Card, SectionTitle, cx } from "./ui";
import { formatNumber } from "@/core/nutrition";
import { applyOp, deltaText, mealOptions, previewOp, type FoodOption, type MealOption, type PlanDayOut } from "./plan-client";
import { usePrototype } from "./prototype-provider";
import type { PlannedMeal } from "@/mocks/plan";
import { foodName as nameOf } from "@/lib/format";

type Pending = { label: string; body: Record<string, unknown> & { op: string }; before?: PlanDayOut; after?: PlanDayOut; changes?: string[]; loading: boolean };

const refOf = (planId: string, version: number, date: string, idx: number) => `pl-${planId}-v${version}-${date}-${idx}`;

const words = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z]+/)
    .filter((w) => w.length > 3);
const SKIP = new Set(["quiero", "cambia", "cambiame", "cambialo", "cambiar", "almuerzo", "desayuno", "colacion", "once", "cena", "comida", "plato", "otro", "otra", "algo", "porfa", "favor"]);

/** Plato que mejor calza con lo pedido («con pollo») sin repetir palabras del plato actual («no quiero cazuela»). */
export function bestOption<T extends { title: string }>(options: T[], want: string, current: string): T | null {
  const now = new Set(words(current));
  const asked = words(want).filter((w) => !SKIP.has(w) && !now.has(w));
  if (!asked.length) return null;
  const scored = options
    .map((o) => ({ o, n: words(o.title).filter((w) => asked.some((a) => w.startsWith(a.slice(0, 5)))).length }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n);
  return scored[0]?.o ?? null;
}

export function PlanMealEditor({ meal, date, onSaved, swap }: { meal: PlannedMeal; date: string; onSaved?: (ref: string) => void; swap?: string | null }) {
  const router = useRouter();
  const { reloadPlans } = usePrototype();
  const p = meal.persisted!;
  const [opts, setOpts] = useState<{ meals: MealOption[]; foods: { item: number; options: FoodOption[] }[] } | null>(null);
  const [quick, setQuick] = useState<MealOption[] | null>(null);
  const [panel, setPanel] = useState<null | "plato" | "rapida" | { item: number } | "hora">(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [time, setTime] = useState(meal.time);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    void mealOptions(meal.id).then((r) => alive && r.ok && setOpts({ meals: r.meals, foods: r.foods }));
    return () => {
      alive = false;
    };
  }, [meal.id]);

  // Desde el asistente (?cambiar=…): se abren las opciones de plato y, si calza alguna con lo pedido, su vista previa.
  const section = useRef<HTMLDivElement>(null);
  const handled = useRef(false);
  useEffect(() => {
    if (swap == null || handled.current || !opts) return;
    handled.current = true;
    setPanel("plato");
    section.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    const best = bestOption(opts.meals, swap, meal.title);
    if (best) void ask(`Cambiar por ${best.title}`, { op: "swap_meal", date, idx: p.idx, recipeId: best.recipeId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [swap, opts]);

  const ask = async (label: string, body: Pending["body"]) => {
    setError(null);
    setPending({ label, body, loading: true });
    const r = await previewOp(p.planId, { ...body, baseVersion: p.version });
    if (!r.ok) {
      setPending(null);
      setError(r.status === 409 ? "Tu minuta cambió en otro dispositivo. Actualizamos la pantalla: revisa y vuelve a intentarlo." : r.problems?.length ? `${r.error} ${r.problems.join("; ")}` : r.error);
      if (r.status === 409) void reloadPlans();
      return;
    }
    setPending({ label, body, before: r.preview.before[0], after: r.preview.after[0], changes: r.preview.changes, loading: false });
  };

  const confirm = async () => {
    if (!pending) return;
    setSaving(true);
    const r = await applyOp(p.planId, { ...pending.body, baseVersion: p.version });
    setSaving(false);
    if (!r.ok) {
      setError(r.status === 409 ? "Tu minuta cambió en otro dispositivo. Revisa la versión actual." : r.error);
      if (r.status === 409) void reloadPlans();
      return;
    }
    // Solo después de la confirmación del servidor se muestra como guardado.
    await reloadPlans();
    setPending(null);
    setPanel(null);
    const next = refOf(p.planId, r.plan.version, date, p.idx);
    if (onSaved) onSaved(next);
    else router.replace(`/comida/${next}?guardado=1`);
  };

  const beforeMeal = pending?.before?.meals.find((m) => m.idx === p.idx);
  const afterMeal = pending?.after?.meals.find((m) => m.idx === p.idx);

  return (
    <>
      <div ref={section} className="scroll-mt-24" />
      <SectionTitle>Ajustar esta comida</SectionTitle>
      <div className="grid grid-cols-2 gap-2">
        <Btn onClick={() => setPanel(panel === "plato" ? null : "plato")} active={panel === "plato"}>
          <RefreshCw className="size-4" /> Otro plato
        </Btn>
        <Btn
          onClick={async () => {
            setPanel(panel === "rapida" ? null : "rapida");
            if (!quick) {
              const r = await mealOptions(meal.id, true);
              if (r.ok) setQuick(r.meals);
            }
          }}
          active={panel === "rapida"}
        >
          <Timer className="size-4" /> Más rápida
        </Btn>
        <Btn onClick={() => ask("Porción más chica", { op: "portion", date, idx: p.idx, factor: 0.85 })}>
          <Minus className="size-4" /> Porción
        </Btn>
        <Btn onClick={() => ask("Porción más grande", { op: "portion", date, idx: p.idx, factor: 1.15 })}>
          <Plus className="size-4" /> Porción
        </Btn>
        <Btn onClick={() => setPanel(panel === "hora" ? null : "hora")} active={panel === "hora"}>
          <Clock className="size-4" /> Cambiar hora
        </Btn>
        <Btn onClick={() => ask(p.locked ? "Desbloquear comida" : "Bloquear comida", { op: "lock", date, idx: p.idx, locked: !p.locked })} testId="bloquear">
          {p.locked ? <LockOpen className="size-4" /> : <Lock className="size-4" />} {p.locked ? "Desbloquear" : "Bloquear"}
        </Btn>
      </div>

      {panel === "hora" && (
        <Card className="mt-2 flex items-center gap-2">
          <div className="flex flex-1 flex-wrap items-center gap-2 text-[14px]">
            Nueva hora
            <TimeInput24 label="Nueva hora" value={time} onChange={setTime} />
          </div>
          <button onClick={() => ask(`Mover a las ${time}`, { op: "time", date, idx: p.idx, time })} className="h-10 rounded-xl bg-accent px-3 text-[14px] font-semibold text-accent-ink">
            Revisar
          </button>
        </Card>
      )}

      {(panel === "plato" || panel === "rapida") && (
        <Card className="mt-2 divide-y divide-line p-0" data-testid="opciones-plato">
          {(panel === "plato" ? opts?.meals : quick)?.map((o) => (
            <button key={o.recipeId} onClick={() => ask(`Cambiar por ${o.title}`, { op: "swap_meal", date, idx: p.idx, recipeId: o.recipeId })} className="block w-full px-4 py-3 text-left">
              <span className="block text-[15px] font-semibold leading-snug">{o.title}</span>
              <span className="block text-[12px] text-ink-3">
                {o.activeMinutes} min activos{o.reason ? ` · ${o.reason}` : ""}
              </span>
              <span className="mt-0.5 block text-[12px] text-ink-2">{deltaText(o.delta)}</span>
            </button>
          )) ?? (
            <p className="flex items-center gap-2 px-4 py-3 text-[14px] text-ink-3">
              <Loader2 className="size-4 animate-spin" /> Buscando opciones compatibles…
            </p>
          )}
          {(panel === "plato" ? opts?.meals : quick)?.length === 0 && <p className="px-4 py-3 text-[14px] text-ink-3">No hay otros platos compatibles para este momento.</p>}
        </Card>
      )}

      <SectionTitle>Cambiar un ingrediente</SectionTitle>
      <Card className="divide-y divide-line p-0">
        {meal.items.map((it, i) => {
          const f = opts?.foods.find((x) => x.item === i);
          const open = typeof panel === "object" && panel?.item === i;
          return (
            <div key={`${it.foodId}-${i}`} className="px-4 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[14px]">{nameOf(it.foodId)}</span>
                {f?.options.length ? (
                  <button onClick={() => setPanel(open ? null : { item: i })} className="h-9 rounded-lg px-2 text-[13px] font-semibold text-accent-strong" aria-expanded={open}>
                    {open ? "Cerrar" : "Cambiar"}
                  </button>
                ) : (
                  <span className="text-[12px] text-ink-3">{opts ? "sin intercambio" : ""}</span>
                )}
              </div>
              {open && (
                <ul className="mt-1 space-y-1 pb-2">
                  {f!.options.map((o) => (
                    <li key={o.foodId}>
                      <button
                        onClick={() => ask(`Cambiar ${nameOf(it.foodId).toLowerCase()} por ${o.name.toLowerCase()}`, { op: "swap_food", date, idx: p.idx, item: i, foodId: o.foodId })}
                        className="flex w-full items-start justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2 text-left"
                      >
                        <span className="text-[14px]">
                          {o.name} · {formatNumber(o.grams)} {o.item.basis}
                          {o.item.measure && <span className="text-ink-3"> (≈ {o.item.measure})</span>}
                          {o.note && <span className="block text-[12px] text-ink-3">{o.note}</span>}
                        </span>
                        <span className="shrink-0 text-[12px] text-ink-2">{deltaText(o.delta)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </Card>
      <button onClick={() => ask("Regenerar este día", { op: "regenerate_day", date })} className="mt-3 h-11 w-full rounded-2xl border border-line text-[14px] font-semibold text-ink-2">
        Regenerar este día (mantiene lo bloqueado)
      </button>

      {error && (
        <p className="mt-3 rounded-2xl bg-surface-2 p-3 text-[13px] text-danger" role="alert">
          {error}
        </p>
      )}

      {pending && (
        <div className="fixed inset-x-0 bottom-0 z-[60] mx-auto max-w-md rounded-t-3xl border border-line bg-bg p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl" role="dialog" aria-label="Revisa el cambio">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[17px] font-semibold">{pending.label}</p>
            <button onClick={() => setPending(null)} aria-label="Cancelar" className="grid size-9 place-items-center rounded-full bg-surface-2">
              <X className="size-4" />
            </button>
          </div>
          {pending.loading ? (
            <p className="mt-3 flex items-center gap-2 text-[14px] text-ink-3">
              <Loader2 className="size-4 animate-spin" /> Calculando el efecto…
            </p>
          ) : (
            <>
              <ul className="mt-2 text-[14px] text-ink-2">
                {pending.changes?.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
              {beforeMeal && afterMeal && (
                <p className="mt-2 text-[14px]">
                  Esta comida: {formatNumber(beforeMeal.totals.kcal)} → <b>{formatNumber(afterMeal.totals.kcal)} kcal</b> ({deltaText({ kcal: afterMeal.totals.kcal - beforeMeal.totals.kcal, protein: afterMeal.totals.protein - beforeMeal.totals.protein, carbs: afterMeal.totals.carbs - beforeMeal.totals.carbs, fat: afterMeal.totals.fat - beforeMeal.totals.fat })})
                </p>
              )}
              {pending.before && pending.after && (
                <p className="mt-1 text-[13px] text-ink-3">
                  Día: {formatNumber(pending.before.totals.kcal)} → {formatNumber(pending.after.totals.kcal)} kcal de {formatNumber(pending.after.target.kcal)} ·{" "}
                  {pending.after.status === "ok" ? "dentro de tolerancia" : pending.after.notices.join(" ")}
                </p>
              )}
              <button onClick={confirm} disabled={saving} className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-accent text-[15px] font-semibold text-accent-ink disabled:opacity-50">
                {saving && <Loader2 className="size-4 animate-spin" />} Confirmar cambio
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}


function Btn({ children, onClick, active, testId }: { children: React.ReactNode; onClick: () => void; active?: boolean; testId?: string }) {
  return (
    <button onClick={onClick} data-testid={testId} className={cx("flex h-11 items-center justify-center gap-1.5 rounded-xl border text-[14px] font-semibold", active ? "border-accent bg-accent/10" : "border-line bg-surface")}>
      {children}
    </button>
  );
}

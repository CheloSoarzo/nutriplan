"use client";
// Piezas del diario compartidas por Hoy y Diario (fase B). Todo número viene del servidor (/api/day).
import Link from "next/link";
import { useState } from "react";
import { Check, Droplets, Loader2, Pencil, Plus, Settings2, Stethoscope, Trash2, X } from "lucide-react";
import { Card, MacroBars, MacroInline, Ring, cx } from "./ui";
import { formatNumber } from "@/core/nutrition";
import { SLOT_LABEL, SLOTS, slotFromPlan, type Slot } from "@/core/meal-log";
import { PLAN_BLOCKED_TEXT } from "@/core/targets";
import { localDate } from "@/core/dates";
import { foodName, unitOf } from "@/lib/format";
import { usePrototype } from "./prototype-provider";
import { addWater, deleteMeal, deleteWater, saveMeal, updateMeal, useDaySummary, type DaySummary, type MealView } from "./diary-client";

const ORIGIN_LABEL: Record<MealView["origin"], string> = {
  manual: "a mano",
  texto: "por texto",
  plan: "del plan",
  asistente: "con el asistente",
  foto: "desde foto",
};

export function PlanBlockedCard() {
  return (
    <Card className="mt-4 flex items-start gap-3" data-testid="plan-bloqueado">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-2">
        <Stethoscope className="size-5" />
      </span>
      <p className="text-[14px] leading-snug text-ink-2">{PLAN_BLOCKED_TEXT}</p>
    </Card>
  );
}

/** Balance del día: objetivo, consumido y restante. Si se pasa, se muestra tal cual y sin culpas. */
export function DayBalanceCard({ day, loading, error }: { day: DaySummary | null; loading?: boolean; error?: string | null }) {
  if (!day)
    return (
      <Card className="mt-4">
        <p className="text-[14px] text-ink-3" role="status">
          {error ?? (loading ? "Cargando tu día…" : "")}
        </p>
      </Card>
    );
  const { target, consumed, remaining, exceeded } = day.balance;
  const fiber = consumed.fiber === null ? null : consumed.fiber;
  return (
    <Card className="mt-4" data-testid="balance">
      <div className="flex items-center gap-5">
        <Ring value={consumed.kcal} max={target?.kcal || Math.max(1, consumed.kcal)}>
          <div>
            {target && remaining ? (
              <>
                <p className="tabular text-[30px] font-semibold leading-none" data-testid="restante">
                  {formatNumber(Math.abs(remaining.kcal))}
                </p>
                <p className="mt-1 text-[12px] text-ink-3">{exceeded ? "kcal sobre el objetivo" : "kcal restantes"}</p>
              </>
            ) : (
              <>
                <p className="tabular text-[30px] font-semibold leading-none">{formatNumber(Math.round(consumed.kcal))}</p>
                <p className="mt-1 text-[12px] text-ink-3">kcal registradas</p>
              </>
            )}
          </div>
        </Ring>
        <div className="flex-1 space-y-1.5">
          <p className="tabular text-[14px] text-ink-2" data-testid="consumido">
            <b className="text-ink">{formatNumber(Math.round(consumed.kcal))}</b>
            {target ? ` de ${formatNumber(target.kcal)} kcal` : " kcal"}
          </p>
          {!day.meals.length && <p className="text-[12px] text-ink-3">0 registrado por ahora.</p>}
          {fiber !== null && consumed.fiberComplete && <p className="tabular text-[12px] text-ink-3">Fibra: {formatNumber(Math.round(fiber))} g</p>}
          {loading && <Loader2 className="size-4 animate-spin text-ink-3" aria-label="Actualizando" />}
        </div>
      </div>
      <div className="mt-5">
        {target ? (
          <MacroBars value={consumed} target={target} />
        ) : (
          <MacroInline m={consumed} />
        )}
      </div>
      {exceeded && <p className="mt-3 text-[12px] leading-snug text-ink-3">Pasaste tu objetivo de hoy. Es un dato para ajustar, no una falta.</p>}
    </Card>
  );
}

/**
 * Resumen del día en una línea para Hoy (14/12, «Hoy simple»): cuánto queda y una barra. Los macros se ven al tocar.
 * El diario mantiene la tarjeta completa (DayBalanceCard).
 */
export function DayBar({ day, loading, error }: { day: DaySummary | null; loading?: boolean; error?: string | null }) {
  const [open, setOpen] = useState(false);
  if (!day)
    return (
      <Card className="mt-3 py-3">
        <p className="text-[14px] text-ink-3" role="status">
          {error ?? (loading ? "Cargando tu día…" : "")}
        </p>
      </Card>
    );
  const { target, consumed, remaining, exceeded } = day.balance;
  const pct = target?.kcal ? Math.min(100, Math.round((consumed.kcal / target.kcal) * 100)) : 0;
  return (
    <Card className="mt-3 py-3" data-testid="balance">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="block w-full text-left">
        <div className="flex items-baseline justify-between gap-3">
          {target && remaining ? (
            <p className="text-[15px]">
              <b className="tabular text-[22px] font-semibold" data-testid="restante">
                {formatNumber(Math.abs(remaining.kcal))}
              </b>{" "}
              <span className="text-ink-2">{exceeded ? "kcal sobre el objetivo" : "kcal restantes"}</span>
            </p>
          ) : (
            <p className="text-[15px]">
              <b className="tabular text-[22px] font-semibold">{formatNumber(Math.round(consumed.kcal))}</b> <span className="text-ink-2">kcal registradas</span>
            </p>
          )}
        </div>
        {target && (
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden>
            <div className={cx("h-full rounded-full", exceeded ? "bg-fat" : "bg-accent")} style={{ width: `${pct}%` }} />
          </div>
        )}
        <span className="mt-1.5 block text-[12px] text-ink-3">{open ? "Ocultar detalle" : "Ver detalle"}</span>
      </button>
      {/* Un solo número a la vista (lo que queda); lo comido y los macros, al tocar. */}
      <p className={cx("tabular text-[13px] text-ink-2", open ? "mt-3" : "sr-only")} data-testid="consumido">
        Comiste {formatNumber(Math.round(consumed.kcal))}
        {target ? ` de ${formatNumber(target.kcal)} kcal` : " kcal"}
      </p>
      {open && <div className="mt-2">{target ? <MacroBars value={consumed} target={target} /> : <MacroInline m={consumed} />}</div>}
      {loading && <Loader2 className="mt-1 size-4 animate-spin text-ink-3" aria-label="Actualizando" />}
    </Card>
  );
}

/** Una comida registrada: ítems, cantidades, kcal y macros; editar, cambiar de fecha o borrar. */
export function LoggedMeal({ meal, onError }: { meal: MealView; onError?: (msg: string) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [moving, setMoving] = useState(false);
  const [newDate, setNewDate] = useState(meal.date);
  const remove = async () => {
    setBusy(true);
    const r = await deleteMeal(meal.id, meal.version);
    setBusy(false);
    if (!r.ok) onError?.(r.error);
  };
  const move = async () => {
    setBusy(true);
    const r = await updateMeal(meal.id, meal.version, { date: newDate });
    setBusy(false);
    if (!r.ok) onError?.(r.error);
    else setMoving(false);
  };
  return (
    <Card className="p-0" data-testid="comida-registrada">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 px-4 pb-2 pt-3 text-left" aria-expanded={open}>
        <div className="min-w-0 flex-1">
          <p className="text-[12px] text-ink-3">
            {meal.time ? `${meal.time} · ` : ""}Registrada {ORIGIN_LABEL[meal.origin]}
          </p>
          <p className="text-[15px] font-semibold leading-snug">{meal.title ?? meal.items.map((i) => i.name).join(", ")}</p>
          <MacroInline m={meal.totals} />
        </div>
        <p className="tabular shrink-0 text-[15px] font-semibold">
          {formatNumber(Math.round(meal.totals.kcal))}
          <span className="block text-right text-[11px] font-normal text-ink-3">kcal</span>
        </p>
      </button>
      {open && (
        <div className="border-t border-line px-4 py-3">
          <ul className="space-y-1.5">
            {meal.items.map((i) => (
              <li key={i.position} className="flex items-baseline justify-between gap-2 text-[13px]">
                <span>
                  {i.name}{" "}
                  <span className="text-ink-3">
                    {i.quantity && i.unit !== "g" && i.unit !== "ml" ? `${formatNumber(i.quantity)} ${i.unit === "unidad" ? "u." : "porc."} · ` : ""}
                    {formatNumber(i.grams)} g{i.estimated ? " · estimado" : ""}
                  </span>
                </span>
                <span className="tabular text-ink-2">{formatNumber(Math.round(i.kcal))} kcal</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-ink-3">Fuente: {[...new Set(meal.items.map((i) => i.source))].join(" · ")}</p>
          {moving ? (
            <div className="mt-3 flex items-center gap-2">
              <input type="date" value={newDate} max={localDate()} onChange={(e) => setNewDate(e.target.value)} aria-label="Nueva fecha" className="h-11 flex-1 rounded-lg bg-surface-2 px-2 text-[14px]" />
              <button onClick={move} disabled={busy || newDate === meal.date} className="h-11 rounded-xl bg-accent px-3 text-[13px] font-semibold text-accent-ink disabled:opacity-40">
                Mover
              </button>
              <button onClick={() => setMoving(false)} aria-label="Cancelar" className="grid size-11 place-items-center rounded-xl bg-surface-2">
                <X className="size-4" />
              </button>
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href={`/registro/resultado?editar=${meal.id}`} className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-surface-2 px-3 text-[13px] font-semibold">
                <Pencil className="size-4" /> Editar
              </Link>
              <button onClick={() => setMoving(true)} className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-surface-2 px-3 text-[13px] font-semibold">
                Cambiar fecha
              </button>
              <button onClick={remove} disabled={busy} className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-surface-2 px-3 text-[13px] font-semibold text-danger disabled:opacity-40">
                <Trash2 className="size-4" /> Borrar
              </button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

/** Comidas registradas agrupadas por momento del día. */
export function MealsBySlot({ day, onError }: { day: DaySummary; onError?: (m: string) => void }) {
  const by = (s: Slot) => day.meals.filter((m) => m.slot === s);
  return (
    <div className="space-y-4">
      {SLOTS.map((s) => (
        <section key={s} aria-label={SLOT_LABEL[s]}>
          <div className="flex items-center justify-between">
            <h3 className="text-[14px] font-semibold">{SLOT_LABEL[s]}</h3>
            <span className="tabular text-[12px] text-ink-3">
              {by(s).length ? `${formatNumber(Math.round(by(s).reduce((a, m) => a + m.totals.kcal, 0)))} kcal` : ""}
            </span>
          </div>
          <div className="mt-1.5 space-y-2">
            {by(s).map((m) => (
              <LoggedMeal key={m.id} meal={m} onError={onError} />
            ))}
            <Link
              href={`/registro?fecha=${day.date}&momento=${s}`}
              className="flex h-11 items-center gap-1.5 rounded-2xl border border-dashed border-line px-3 text-[13px] font-semibold text-ink-2"
            >
              <Plus className="size-4" /> Agregar a {SLOT_LABEL[s].toLowerCase()}
            </Link>
          </div>
        </section>
      ))}
    </div>
  );
}

export const DEFAULT_WATER_UNITS = [
  { name: "Vaso", ml: 250 },
  { name: "Botella", ml: 500 },
];

/** Agua del día. Sin meta universal; con enfermedad renal se recuerda seguir la indicación profesional. */
export function WaterCard({ day, className }: { day: DaySummary | null; className?: string }) {
  const { hydrationUnits, setHydrationUnits, body } = usePrototype();
  const units = hydrationUnits.length ? hydrationUnits : DEFAULT_WATER_UNITS;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [custom, setCustom] = useState("");
  const [other, setOther] = useState(false);
  const [draftUnits, setDraftUnits] = useState(units);
  const date = day?.date;
  const add = async (ml: number, label: string | null) => {
    if (!date) return;
    setBusy(true);
    const r = await addWater(date, ml, label);
    setBusy(false);
    setError(r.ok ? null : r.error);
  };
  const renal = body?.health.includes("Enfermedad renal");
  return (
    <Card className={cx("py-3", className)} data-testid="agua">
      <div className="flex items-center justify-between">
        <p className="flex items-baseline gap-1.5 text-[13px] text-ink-3">
          <Droplets className="size-4 self-center text-protein" /> Agua
          <span className="tabular text-[17px] font-semibold text-ink" data-testid="agua-total">
            {formatNumber(day?.water.totalMl ?? 0)} <span className="text-[12px] font-normal text-ink-3">ml</span>
          </span>
        </p>
        <button onClick={() => setEditing(!editing)} aria-label="Unidades de agua" className="-m-2 grid size-11 place-items-center text-ink-3">
          <Settings2 className="size-4" />
        </button>
      </div>
      {renal && <p className="mt-1 text-[12px] leading-snug text-ink-3">Sigue la indicación de líquidos de tu equipo de salud.</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {units.map((u) => (
          <button key={u.name + u.ml} disabled={busy || !date} onClick={() => add(u.ml, u.name)} className="inline-flex h-10 items-center gap-1 rounded-xl bg-surface-2 px-3 text-[13px] font-semibold disabled:opacity-40">
            <Plus className="size-3.5" /> {u.name} {u.ml} ml
          </button>
        ))}
        {!other && (
          <button onClick={() => setOther(true)} className="inline-flex h-10 items-center rounded-xl px-2 text-[13px] font-semibold text-ink-2">
            Otra cantidad
          </button>
        )}
      </div>
      {other && (
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const ml = Math.round(Number(custom));
          if (ml > 0) void add(ml, null).then(() => setCustom(""));
        }}
      >
        <input autoFocus inputMode="numeric" value={custom} onChange={(e) => setCustom(e.target.value.replace(/\D/g, ""))} placeholder="Otra cantidad (ml)" aria-label="Otra cantidad en ml" className="h-11 min-w-0 flex-1 rounded-lg bg-surface-2 px-2 text-[14px]" />
        <button disabled={busy || !custom} className="h-11 rounded-xl bg-accent px-3 text-[13px] font-semibold text-accent-ink disabled:opacity-40">
          Agregar
        </button>
      </form>
      )}
      {error && <p className="mt-2 text-[12px] text-danger" role="alert">{error}</p>}
      {!!day?.water.entries.length && (
        <ul className="mt-3 space-y-1">
          {day.water.entries.map((w) => (
            <li key={w.id} className="flex items-center justify-between text-[13px]">
              <span className="tabular">
                {w.label ? `${w.label} · ` : ""}
                {formatNumber(w.ml)} ml
              </span>
              <button aria-label={`Borrar ${w.ml} ml`} onClick={() => void deleteWater(w.id)} className="-mr-2 grid size-11 place-items-center text-ink-3">
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <div className="mt-3 rounded-2xl bg-surface-2 p-3">
          <p className="text-[12px] text-ink-3">Tus medidas habituales</p>
          {draftUnits.map((u, i) => (
            <div key={i} className="mt-2 flex gap-2">
              <input value={u.name} aria-label="Nombre" onChange={(e) => setDraftUnits(draftUnits.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className="h-11 min-w-0 flex-1 rounded-lg bg-surface px-2 text-[14px]" />
              <input inputMode="numeric" value={u.ml || ""} aria-label="ml" onChange={(e) => setDraftUnits(draftUnits.map((x, j) => (j === i ? { ...x, ml: Number(e.target.value.replace(/\D/g, "")) } : x)))} className="h-11 w-20 rounded-lg bg-surface px-2 text-[14px]" />
              <button aria-label="Quitar" onClick={() => setDraftUnits(draftUnits.filter((_, j) => j !== i))} className="grid size-11 place-items-center">
                <X className="size-4" />
              </button>
            </div>
          ))}
          <div className="mt-2 flex gap-2">
            {draftUnits.length < 6 && (
              <button onClick={() => setDraftUnits([...draftUnits, { name: "Taza", ml: 200 }])} className="h-11 rounded-xl bg-surface px-3 text-[13px] font-semibold">
                Agregar medida
              </button>
            )}
            <button
              onClick={() => {
                setHydrationUnits(draftUnits.filter((u) => u.name.trim() && u.ml >= 10 && u.ml <= 3000));
                setEditing(false);
              }}
              className={cx("h-11 rounded-xl bg-accent px-3 text-[13px] font-semibold text-accent-ink")}
            >
              Guardar medidas
            </button>
          </div>
        </div>
      )}
    </Card>
  );
}

/**
 * «Me la comí tal cual»: registra la comida del plan como consumida. El servidor arma los ingredientes desde el
 * plan (no confía en el teléfono) y la clave plan:<id> evita duplicarla con un doble toque.
 */
export function PlanMealLog({ mealId, planSlot, date, today, items }: { mealId: string; planSlot: string; date: string; today: string; items?: { foodId: string; grams: number; measure?: string | null }[] }) {
  const { day, error: dayError, loading: dayLoading, reload } = useDaySummary(date);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Minuta guardada (fase C2): primero se muestran los ingredientes y cantidades de esa versión y se pide confirmar.
  const [confirming, setConfirming] = useState(false);
  if (date > today) return null;
  // Una comida de la minuta cuenta como registrada aunque después cambie la versión de la minuta.
  const base = (id: string | null) => id?.replace(/-v\d+-(\d{4}-\d{2}-\d{2}-\d+)$/, "-$1");
  const logged = day?.meals.find((m) => m.plannedMealId === mealId || (mealId.startsWith("pl-") && base(m.plannedMealId) === base(mealId)));
  if (logged)
    return (
      <p className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-surface-2 text-[15px] font-semibold" data-testid="plan-registrada">
        <Check className="size-4" /> Registrada en tu diario · {formatNumber(Math.round(logged.totals.kcal))} kcal
      </p>
    );
  const ate = async () => {
    setBusy(true);
    setError(null);
    const r = await saveMeal({ date, origin: "plan", plannedMealId: mealId, slot: slotFromPlan(planSlot), idempotencyKey: `plan:${mealId}` });
    setBusy(false);
    if (!r.ok) setError(r.error);
  };
  if (items && confirming)
    return (
      <div className="rounded-2xl border border-line bg-surface p-4" data-testid="confirmar-plan">
        <p className="text-[15px] font-semibold">¿Registrar esto en tu diario?</p>
        <ul className="mt-2 text-[14px] text-ink-2">
          {items.map((i, k) => (
            <li key={`${i.foodId}-${k}`}>
              {foodName(i.foodId)} · {formatNumber(i.grams)} {unitOf(i.foodId)}
              {i.measure ? ` (≈ ${i.measure})` : ""}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[12px] text-ink-3">Planificado no es consumido: solo se registra cuando confirmas.</p>
        <div className="mt-3 grid gap-2">
          <button onClick={ate} disabled={busy || !day} className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-accent text-[15px] font-semibold text-accent-ink disabled:opacity-40">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Confirmar registro
          </button>
          <Link href={`/registro/resultado?plan=${encodeURIComponent(mealId)}&fecha=${date}`} className="flex h-12 items-center justify-center rounded-2xl border border-line bg-surface text-[15px] font-semibold">
            Ajustar cantidades antes
          </Link>
          <button onClick={() => setConfirming(false)} className="h-10 text-[14px] text-ink-2">
            Cancelar
          </button>
        </div>
        {error && <p className="mt-2 text-center text-[13px] text-danger" role="alert">{error}</p>}
      </div>
    );
  return (
    <>
      <button onClick={items ? () => setConfirming(true) : ate} disabled={busy || !day} className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-accent text-[15px] font-semibold text-accent-ink disabled:opacity-40">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Me la comí tal cual
      </button>
      <Link href={`/registro/resultado?plan=${encodeURIComponent(mealId)}&fecha=${date}`} className="flex h-12 items-center justify-center rounded-2xl border border-line bg-surface text-[15px] font-semibold">
        Comí algo distinto · ajustar
      </Link>
      {error && <p className="text-center text-[13px] text-danger" role="alert">{error}</p>}
      {!day && dayError && !dayLoading && (
        <button onClick={() => void reload()} className="h-10 text-[13px] text-danger" role="alert">
          No pude cargar tu diario de hoy. Toca para reintentar
        </button>
      )}
    </>
  );
}
